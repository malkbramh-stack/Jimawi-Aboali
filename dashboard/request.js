// Share only overlapping requests in this page. Never persist credentials or responses.
const apiFetch=(()=>{
  const pending=new Map(),files=new WeakMap();
  let serial=0,revision=0;
  return async (url,options={})=>{
    const {method='GET',body,headers}=options;
    let payload=body,action;
    if(body instanceof Blob){
      if(!files.has(body))files.set(body,++serial);
      payload=files.get(body);
    }else if(typeof body==='string'&&headers?.['Content-Type']==='application/json'){
      const data=JSON.parse(body);
      action=data.action;
      payload=Object.keys(data).sort().map(k=>[k,data[k]]);
    }
    const read=method==='GET'||['read','status','list'].includes(action);
    const key=JSON.stringify([method,url,headers,payload,read?revision:null]);
    const existing=pending.get(key);
    if(existing)return (await existing).clone();
    if(!read)revision++;
    const request=fetch(url,options).then(async response=>{
      // Buffer small JSON API replies so each consumer has its own readable body.
      const bytes=await response.arrayBuffer();
      return new Response(bytes.byteLength?bytes:null,{status:response.status,headers:response.headers});
    });
    pending.set(key,request);
    try{return (await request).clone()}
    finally{pending.delete(key);if(!read)revision++}
  };
})();

function debounceSearch(fn,delay=260){
  let timer;
  return (...args)=>{clearTimeout(timer);timer=setTimeout(()=>fn(...args),delay)};
}

function deferImage(image,src){
  image.decoding='async';image.loading='lazy';
  if(!('IntersectionObserver' in window)){image.src=src;return}
  const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){
      observer.disconnect();image.src=src;
    }
  });
  observer.observe(image);
}
