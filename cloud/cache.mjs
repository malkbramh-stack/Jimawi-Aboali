// Optional Upstash REST cache. Only authenticated directory requests reach here.
export async function redis(env,command){
  const url=env.UPSTASH_REDIS_REST_URL,token=env.UPSTASH_REDIS_REST_TOKEN;
  if(!token||!/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/i.test(url))return null;
  try{
    const res=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(500),
      headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(command)});
    return res.ok?(await res.json()).result:null;
  }catch{return null}
}
