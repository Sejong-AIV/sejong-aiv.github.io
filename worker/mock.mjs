// Local fixtures only. Never imported by the deployed Worker.
import {generateKeyPair,SignJWT} from 'jose'
import {handle} from './index.mjs'
import {repo} from './github.mjs'
import {randomBytes} from 'node:crypto'

export const demoAccounts = new Map([['one','editor@example.invalid'],['two','member@example.invalid']])
export async function mock(origin,store) {
  const {publicKey,privateKey}=await generateKeyPair('RS256')
  const issuer='https://practice.cloudflareaccess.com', audience='a'.repeat(64)
  const access={issuer,audience,keys:publicKey}
  const sessions=new Map(), allowed=new Set(demoAccounts.values())
  async function sign(claims={}) {
    return new SignJWT({type:'app',email:demoAccounts.get('one'),sub:'one',aud:audience,iss:issuer,
      iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,...claims})
      .setProtectedHeader({alg:'RS256'}).sign(privateKey)
  }
  async function enter(person) {
    const email=demoAccounts.get(person)
    if(!allowed.has(email)) return null
    const sid=randomBytes(32).toString('base64url')
    sessions.set(sid,{email,token:await sign({email,sub:person})})
    return sid
  }
  const backend={
    async snapshot(head) {
      if(head && head!==store.head) throw new Error()
      return {head:store.head,files:store.tree}
    },
    async commit(input) {
      if(input.expectedHeadOid!==store.head || input.branch.branchName!=='main' || input.branch.repositoryNameWithOwner!==repo)
        return {errors:[{}]}
      const oid=await store.commit(input)
      return {data:{createCommitOnBranch:{commit:{oid}}}}
    }
  }
  function lookup(sid) {
    const record=sessions.get(sid)
    return record && allowed.has(record.email) ? record.token : null
  }
  return {allowed,enter,lookup,sign,access,leave:sid=>sessions.delete(sid),handle(req,sid){
    const token=lookup(sid)
    req.headers.delete('Cf-Access-Jwt-Assertion')
    if(token) req.headers.set('Cf-Access-Jwt-Assertion',token)
    return handle(req,{origin,access,connect:()=>backend,serve:()=>new Response(null,{status:404})})
  }}
}
