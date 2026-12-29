/** Explicit attachment on an object's relative box; not an ERD row binding. */
export function validBoxPort(port){return port==null||typeof port==='object'&&!Array.isArray(port)&&Object.keys(port).sort().join(',')==='offset,side'&&['left','right','top','bottom'].includes(port.side)&&Number.isFinite(port.offset)&&port.offset>=0&&port.offset<=1;}
export function boxPort(o,port){
 if(!port||!validBoxPort(port))return null;
 const w=o.w||182,h=o.h||118,cx=o.x+w/2,cy=o.y+h/2,a=(Number(o.rotation)||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const t=port.offset,side=port.side,x=side==='left'?0:side==='right'?w:t*w,y=side==='top'?0:side==='bottom'?h:t*h,n=side==='left'?[-1,0]:side==='right'?[1,0]:side==='top'?[0,-1]:[0,1],dx=x-w/2,dy=y-h/2;
 return{point:{x:cx+c*dx-s*dy,y:cy+s*dx+c*dy},normal:{x:c*n[0]-s*n[1],y:s*n[0]+c*n[1]}};
}
