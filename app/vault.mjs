const encode=x=>new TextEncoder().encode(x)
const b64=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('')
function from(s){
 if(typeof s!=='string'||s.length%2||!/^[a-f0-9]+$/.test(s))throw Error('Invalid vault encoding')
 return Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
}
async function derive(pass,salt){
 if(pass.length<12)throw Error('Use at least 12 characters for your passphrase.')
 const key=await crypto.subtle.importKey('raw',encode(pass),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(profiles,pass){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const key=await derive(pass,salt)
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encode(JSON.stringify(profiles)))
 return JSON.stringify({v:3,pass,salt:b64(salt),iv:b64(iv),ct:b64(ciphertext)})
}
export async function restore(text,pass){
 const d=JSON.parse(text)
 if(d.v===3)pass=d.pass
 else if(d.v!==2)throw Error('Expected a Freecord vault')
 if(typeof pass!=='string')throw Error('This older backup requires a passphrase.')
 const key=await derive(pass,from(d.salt))
 const a=await crypto.subtle.decrypt({name:'AES-GCM',iv:from(d.iv)},key,from(d.ct))
 return JSON.parse(new TextDecoder().decode(a))
}
