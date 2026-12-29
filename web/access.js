/** Startup access is pending/read-only until sharing returns an authoritative role. */
export function pendingAccess(){return{role:'anonymous',enabled:false,pending:true};}
export function initializeAccess(host=globalThis.window){
 if(host&&host.MeluetAccess==null)host.MeluetAccess=pendingAccess();
 return host?.MeluetAccess;
}
initializeAccess();
