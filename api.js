// Existing V2 Worker contract. All privileged calls remain server-authorized.
export const WORKER='https://scs-app-v2.karikalan-indo.workers.dev';
const allowed=new Set(['tournaments','scoreboard']);
export async function post(module,path,body,timeout=20000){
  if(!allowed.has(module)||!path.startsWith('/'))throw Error('Invalid service request.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(WORKER+path,{method:'POST',headers:{'Content-Type':'application/json','X-SCS-App':module},body:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.error)throw Object.assign(Error(typeof data.error==='string'?data.error:'Service request failed.'),{status:response.status});
    return data;
  }catch(error){
    if(error.name==='AbortError')throw Error('Connection timed out. Please retry.');
    if(error instanceof TypeError)throw Error('Connection unavailable. Please retry.');
    throw error;
  }finally{clearTimeout(timer);}
}
