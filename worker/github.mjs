// One repository, one installation. No user token, repository name or API URL from the browser.
import {SignJWT, importPKCS8} from 'jose'
export const repo = 'Sejong-AIV/sejong-aiv.github.io'
export const branch = 'main'
const api = '/repos/' + repo
const query='mutation ($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input:$input) { commit { oid } } }'
export class PublishError extends Error {}

export function appConfig(env) {
  const [owner,installation,repository]=[env.OWNER_ID,env.INSTALLATION_ID,env.REPOSITORY_ID].map(Number)
  const client=env.GITHUB_CLIENT_ID
  const pem=env.GITHUB_PRIVATE_KEY?.trim().replaceAll('\\n','\n')
  if (!client || !pem?.startsWith('-----BEGIN PRIVATE KEY-----') ||
      ![owner,installation,repository].every(id=>Number.isSafeInteger(id) && id>0))
    throw new Error('GitHub App settings missing')
  return {owner,installation,repository,client,pem}
}

export async function publisher({owner,installation,repository,client,pem}, write, transport=fetch) {
  const denied=()=>{throw new PublishError('홈페이지 저장소 연결을 확인해 주세요.')}
  async function github(token,path,body) {
    const headers={Accept:'application/vnd.github+json','User-Agent':'AIV-editor',Authorization:'Bearer '+token}
    const opts={headers,redirect:'error',cache:'no-store'}
    if(body) {
      headers['Content-Type']='application/json'
      Object.assign(opts,{method:'POST',body:JSON.stringify(body)})
    }
    const res=await transport('https://api.github.com'+path,opts)
    if(!res.ok) denied()
    return res.json()
  }
  const now=Math.floor(Date.now()/1000)
  const key=await importPKCS8(pem,'RS256')
  const signed=await new SignJWT({}).setProtectedHeader({alg:'RS256'}).setIssuer(client)
    .setIssuedAt(now-60).setExpirationTime(now+300).sign(key)
  const route='/app/installations/'+installation
  const app=await github(signed,route)
  if(app.id!==installation || app.account?.id!==owner || app.account?.login!=='Sejong-AIV' ||
    app.repository_selection!=='selected' || app.permissions?.contents!=='write' || app.suspended_at) denied()
  const contents=write?'write':'read'
  const grant=await github(signed,route+'/access_tokens',{repository_ids:[repository],permissions:{contents}})
  if(!grant.token || grant.permissions?.contents!==contents || !(Date.parse(grant.expires_at)>Date.now())) denied()
  const listing=await github(grant.token,'/installation/repositories')
  const only=listing.repositories?.[0]
  if(listing.total_count!==1 || only?.id!==repository || only.full_name!==repo || only.owner?.id!==owner ||
      only.archived || only.disabled || only.private) denied()
  return {
    async snapshot(head) {
      if(!head) head=(await github(grant.token,api+'/git/ref/heads/'+branch)).object?.sha
      if(!/^[a-f0-9]{40}$/.test(head)) denied()
      const data=await github(grant.token,api+'/git/trees/'+head+'?recursive=1')
      if(data.truncated || !Array.isArray(data.tree)) denied()
      const files=data.tree.filter(f=>f.type==='blob' && f.path.startsWith('content/')).map(({path,sha,size})=>({path,sha,size}))
      return {head,files}
    },
    async commit(input) {
      if(!write || input.branch?.repositoryNameWithOwner!==repo || input.branch?.branchName!==branch) denied()
      return github(grant.token,'/graphql',{query,variables:{input}})
    }
  }
}
