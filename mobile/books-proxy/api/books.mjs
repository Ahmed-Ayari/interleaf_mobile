// Only the Books volumes endpoint is reachable. No client URLs, headers or keys are forwarded.
const clients = new Map()
let minute = 0, total = 0
export default async function books(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin','https://localhost')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers','Content-Type')
  if(req.method==='OPTIONS')return res.status(204).end()
  if(req.method!=='POST')return res.status(405).end()
  if(req.headers.origin && req.headers.origin!=='https://localhost')return res.status(403).end()
  const now=Math.floor(Date.now()/60000)
  if(now!==minute){clients.clear();minute=now;total=0}
  const ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown'
  const count=clients.get(ip)||0
  if(count>=8||total>=40){res.setHeader('Retry-After','60');return res.status(429).end()}
  clients.set(ip,count+1); total++
  const q=req.body?.q
  if(typeof q!=='string'||q.trim().length<2||q.length>150||/[\x00-\x1F]/.test(q))return res.status(400).end()
  if(!process.env.GOOGLE_BOOKS_API_KEY)return res.status(503).end()
  const url=new URL('https://www.googleapis.com/books/v1/volumes')
  url.search=new URLSearchParams({q:q.trim(),maxResults:'10',printType:'books',fields:'items(id,volumeInfo(title,authors,publishedDate,industryIdentifiers,imageLinks,infoLink,description,categories,language))'})
  try{
    const response=await fetch(url,{headers:{'X-Goog-Api-Key':process.env.GOOGLE_BOOKS_API_KEY},signal:AbortSignal.timeout(9000),redirect:'error'})
    if(!response.ok)return res.status(response.status===429?429:502).end()
    const data=await response.json()
    return res.status(200).json({items:data.items||[]})
  }catch{return res.status(502).end()}
}
