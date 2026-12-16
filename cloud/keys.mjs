import {generateRegistrationOptions,generateAuthenticationOptions,verifyRegistrationResponse,verifyAuthenticationResponse} from '@simplewebauthn/server';
export const keySchema=[
  'CREATE TABLE IF NOT EXISTS passkeys(credential TEXT PRIMARY KEY,id TEXT,keyData BLOB,counter INTEGER,created INTEGER)',
  'CREATE INDEX IF NOT EXISTS key_owner ON passkeys(id)',
  'CREATE TABLE IF NOT EXISTS challenges(ref TEXT PRIMARY KEY,subject TEXT,challenge TEXT,expires INTEGER)',
  'CREATE INDEX IF NOT EXISTS challenge_expiry ON challenges(expires)'
];
export async function passkey(db,params,account,origin,session){
  const rpID=new URL(origin).hostname,id=account?.name.toLowerCase(),{action,ref}=params;
  const q=(sql,...args)=>db.prepare(sql).bind(...args);
  const enroll=action==='enroll'||action==='confirmKey';
  if(enroll||action==='clearKeys'){
    if(!id||!await q('SELECT 1 FROM devices WHERE digest=? AND created>?',session,Date.now()-300000).first())throw Error();
    if(action==='clearKeys'){await q('DELETE FROM passkeys WHERE id=?',id).run();return {ok:true}}
  }
  const subject=enroll?session:'login';
  if(action==='enroll'||action==='signIn'){
    let options;
    if(enroll){
      const keys=(await q('SELECT credential FROM passkeys WHERE id=?',id).all()).results;
      if(keys.length>=8)throw Error();
      options=await generateRegistrationOptions({rpName:'Jimawi AboAli',rpID,userName:account.name,userID:new TextEncoder().encode(id),
        excludeCredentials:keys.map(k=>({id:k.credential})),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}});
    }else options=await generateAuthenticationOptions({rpID,userVerification:'required'});
    const nonce=crypto.randomUUID();
    await db.batch([q('DELETE FROM challenges WHERE expires<=?',Date.now()),q('INSERT INTO challenges VALUES(?,?,?,?)',nonce,subject,options.challenge,Date.now()+120000)]);
    return {options,ref:nonce};
  }
  if(typeof ref!=='string'||ref.length!==36||typeof params.response?.id!=='string')throw Error();
  const row=await q('DELETE FROM challenges WHERE ref=? AND subject=? AND expires>? RETURNING challenge',ref,subject,Date.now()).first();
  if(!row)throw Error();
  const expected={response:params.response,expectedChallenge:row.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
  if(action==='confirmKey'){
    const result=await verifyRegistrationResponse(expected);
    if(!result.verified)throw Error();
    const c=result.registrationInfo.credential;
    await q('INSERT INTO passkeys VALUES(?,?,?,?,?)',c.id,id,c.publicKey,c.counter,Date.now()).run();return {ok:true};
  }
  if(action!=='confirmLogin')throw Error();
  const key=await q('SELECT credential,keyData,counter,name FROM passkeys JOIN accounts USING(id) LEFT JOIN plans USING(id) WHERE credential=? AND coalesce(blocked,0)=0',params.response.id).first();
  if(!key)throw Error();
  const result=await verifyAuthenticationResponse({...expected,credential:{id:key.credential,publicKey:new Uint8Array(key.keyData),counter:key.counter}});
  if(!result.verified)throw Error();
  await q('UPDATE passkeys SET counter=? WHERE credential=?',result.authenticationInfo.newCounter,key.credential).run();
  return {login:key.name};
}
