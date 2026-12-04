import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';
import { z } from 'zod';
import { pool, initDb } from './db.js';

const app = express();
const server = http.createServer(app);
const allowed = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(x => x.trim());
const io = new Server(server, { cors: { origin: allowed, methods: ['GET','POST','PATCH'] } });
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: allowed, credentials: true }));
app.use(express.json({ limit: '40kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/reports', rateLimit({ windowMs: 60 * 1000, limit: 45, standardHeaders: 'draft-7', legacyHeaders: false }));

const tokenFor = user => jwt.sign({ id: user.id, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: '7d' });
function auth(req,res,next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i,'');
  if (!token) return res.status(401).json({ error: 'سجل الدخول أولاً' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'انتهت الجلسة، سجل الدخول مجدداً' }); }
}
const admin = (req,res,next) => req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'هذه الصلاحية للمشرف فقط' });
const categories = ['electricity','water','internet','roads','sewage','cleaning','other'];
const governorates = ['بغداد','بابل','البصرة','نينوى','أربيل','النجف','كربلاء','ذي قار','ديالى','الأنبار','واسط','القادسية','ميسان','المثنى','صلاح الدين','كركوك','دهوك','السليمانية'];
const reportSchema = z.object({ category:z.enum(categories), title:z.string().trim().min(5).max(120), description:z.string().trim().min(10).max(1000), governorate:z.enum(governorates), area:z.string().trim().max(100).default(''), latitude:z.number().min(28).max(38.7), longitude:z.number().min(38).max(49.5) });

app.get('/api/health', (req,res) => res.json({ ok:true, service:'NABD API', time:new Date().toISOString() }));
app.post('/api/auth/register', async (req,res) => {
  const schema = z.object({ name:z.string().trim().min(2).max(80), email:z.string().email().max(180), password:z.string().min(8).max(100) });
  const parsed = schema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error:'تحقق من الاسم والبريد وكلمة المرور (8 أحرف على الأقل)' });
  try {
    const { name,email,password } = parsed.data; const hash = await bcrypt.hash(password,12);
    const result = await pool.query('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role',[name,email.toLowerCase(),hash]);
    const user = result.rows[0]; res.status(201).json({ token:tokenFor(user), user });
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error:'هذا البريد مسجل مسبقاً' }); console.error(e); res.status(500).json({ error:'تعذر إنشاء الحساب حالياً' }); }
});
app.post('/api/auth/login', async (req,res) => {
  const schema = z.object({ email:z.string().email(), password:z.string().min(1) }); const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'أدخل بريداً إلكترونياً وكلمة مرور صحيحة'});
  try { const r=await pool.query('SELECT id,name,email,password_hash,role FROM users WHERE email=$1',[parsed.data.email.toLowerCase()]); const u=r.rows[0];
    if(!u || !(await bcrypt.compare(parsed.data.password,u.password_hash))) return res.status(401).json({error:'البريد أو كلمة المرور غير صحيحة'});
    const user={id:u.id,name:u.name,email:u.email,role:u.role}; res.json({token:tokenFor(user),user});
  } catch(e){console.error(e);res.status(500).json({error:'تعذر تسجيل الدخول'});}
});
app.get('/api/me',auth,async(req,res)=>{const r=await pool.query('SELECT id,name,email,role FROM users WHERE id=$1',[req.user.id]); if(!r.rows[0])return res.status(404).json({error:'الحساب غير موجود'});res.json({user:r.rows[0]});});

const reportSelect = `SELECT r.id,r.category,r.title,r.description,r.governorate,r.area,r.latitude,r.longitude,r.status,r.confirmations,r.created_at,
  CASE WHEN r.created_at > NOW() - INTERVAL '2 hours' THEN 'recent' ELSE 'older' END AS freshness
  FROM reports r`;
app.get('/api/reports',async(req,res)=>{
  try { const values=[]; let where=[]; if(req.query.governorate){values.push(req.query.governorate);where.push(`r.governorate=$${values.length}`)}
    if(req.query.category && categories.includes(req.query.category)){values.push(req.query.category);where.push(`r.category=$${values.length}`)}
    if(req.query.status && ['pending','verified','resolved'].includes(req.query.status)){values.push(req.query.status);where.push(`r.status=$${values.length}`)}
    values.push(Math.min(Math.max(Number(req.query.limit)||200,1),500)); const sql=`${reportSelect} ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY r.created_at DESC LIMIT $${values.length}`;
    const result=await pool.query(sql,values); res.json({reports:result.rows});
  }catch(e){console.error(e);res.status(500).json({error:'تعذر تحميل البلاغات'});}
});
app.post('/api/reports',auth,async(req,res)=>{
  const parsed=reportSchema.safeParse(req.body); if(!parsed.success)return res.status(400).json({error:'البيانات غير مكتملة أو الموقع خارج حدود العراق'});
  try {const d=parsed.data; const r=await pool.query(`INSERT INTO reports(user_id,category,title,description,governorate,area,latitude,longitude)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,category,title,description,governorate,area,latitude,longitude,status,confirmations,created_at`,[req.user.id,d.category,d.title,d.description,d.governorate,d.area,d.latitude,d.longitude]);
    io.emit('report:new',r.rows[0]);res.status(201).json({report:r.rows[0]});
  }catch(e){console.error(e);res.status(500).json({error:'تعذر حفظ البلاغ'});}
});
app.post('/api/reports/:id/confirm',auth,async(req,res)=>{
  const id=Number(req.params.id);if(!Number.isSafeInteger(id))return res.status(400).json({error:'رقم البلاغ غير صحيح'});
  try {await pool.query('INSERT INTO report_votes(report_id,user_id) VALUES($1,$2)',[id,req.user.id]);const r=await pool.query(`UPDATE reports SET confirmations=confirmations+1,updated_at=NOW(),status=CASE WHEN confirmations+1>=3 AND status='pending' THEN 'verified' ELSE status END WHERE id=$1 RETURNING id,confirmations,status`,[id]);if(!r.rows[0])return res.status(404).json({error:'البلاغ غير موجود'});io.emit('report:update',r.rows[0]);res.json({report:r.rows[0]});}
  catch(e){if(e.code==='23505')return res.status(409).json({error:'سبق وأكدت هذا البلاغ'});console.error(e);res.status(500).json({error:'تعذر تأكيد البلاغ'});}
});
app.patch('/api/reports/:id/status',auth,admin,async(req,res)=>{
  const statusSchema=z.object({status:z.enum(['pending','verified','resolved','rejected'])});const p=statusSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:'حالة غير صحيحة'});
  try{const r=await pool.query('UPDATE reports SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id,status,confirmations',[p.data.status,Number(req.params.id)]);if(!r.rows[0])return res.status(404).json({error:'البلاغ غير موجود'});io.emit('report:update',r.rows[0]);res.json({report:r.rows[0]});}catch(e){console.error(e);res.status(500).json({error:'تعذر تحديث البلاغ'});}
});
app.get('/api/stats',async(req,res)=>{try{const [total,byStatus,byCategory,byGovernorate]=await Promise.all([
  pool.query('SELECT COUNT(*)::int AS count FROM reports'),pool.query('SELECT status,COUNT(*)::int AS count FROM reports GROUP BY status'),
  pool.query('SELECT category,COUNT(*)::int AS count FROM reports GROUP BY category'),pool.query('SELECT governorate,COUNT(*)::int AS count FROM reports GROUP BY governorate ORDER BY count DESC LIMIT 8')]);
  res.json({total:total.rows[0].count,byStatus:byStatus.rows,byCategory:byCategory.rows,byGovernorate:byGovernorate.rows});
}catch(e){console.error(e);res.status(500).json({error:'تعذر تحميل الإحصائيات'});}});

const clientDist = new URL('../../client/dist/', import.meta.url);
app.use(express.static(clientDist.pathname));
app.get('*',(req,res)=>{if(req.path.startsWith('/api/'))return res.status(404).json({error:'المسار غير موجود'});res.sendFile('index.html',{root:clientDist.pathname},err=>{if(err)res.status(404).send('Frontend not built. Run npm run build in the client folder.');});});

const port=Number(process.env.PORT)||4000;
await initDb();
server.listen(port,()=>console.log(`NABD API listening on ${port}`));
