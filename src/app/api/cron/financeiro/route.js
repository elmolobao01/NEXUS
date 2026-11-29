import {run} from '@/lib/finance/service.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req){if(!process.env.CRON_SECRET||req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:'Unauthorized'},{status:401});try{return Response.json({processed:await run()});}catch{return Response.json({error:'Finance job failed'},{status:503});}}
