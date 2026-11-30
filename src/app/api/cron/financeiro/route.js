import {sendNotices} from '@/lib/finance/production-notices.mjs';
import {env,run,reconcileBatch} from '@/lib/finance/service.mjs';
import {simulateNotices} from '@/lib/finance/notifications.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req){
 if(!process.env.CRON_SECRET||req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:'Unauthorized'},{status:401});
 try{const reconciliation=await reconcileBatch({deadline:Date.now()+12000});const simulated=env==='sandbox'?await simulateNotices({deadline:Date.now()+8000}):0;const processed=await run({deadline:Date.now()+12000});const emailsSent=await sendNotices();return Response.json({processed,simulated,reconciliation,environment:env,emailsSent});}catch{return Response.json({error:'Finance job failed'},{status:503});}
}
