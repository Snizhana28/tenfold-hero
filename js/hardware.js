import * as T from 'three';

// All parts use the local axes of their GLB assembly. Batch static pieces
// per finish so the small fasteners don't each need a separate draw call.
export function fitHardware(node, mats, env) {
  const batches = new Map();
  const finish = (color,metalness,roughness) => {
    const m = new T.MeshStandardMaterial({color,metalness,roughness,envMap:env});
    m.onBeforeCompile = mats.steel.onBeforeCompile;
    return m;
  };
  const alloy = finish(0xb1b5b8,.96,.26), anodized = finish(0x34383a,.82,.32);
  const recess = finish(0x101214,.36,.49), hide = finish(0x1c1e20,.03,.69);
  function part(parent, material, geo, x,y,z, rx=0,ry=0,rz=0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x,y,z);
    const key = parent.uuid+material.uuid;
    if (!batches.has(key)) batches.set(key,{parent,material,pos:[],norm:[]});
    const group = batches.get(key);
    for(const n of g.attributes.position.array) group.pos.push(n);
    for(const n of g.attributes.normal.array) group.norm.push(n);
    g.dispose(); if(g!==geo) geo.dispose();
  }
  const disc = (parent,m,x,y,z,r,h,count=48) =>
    part(parent,m,new T.CylinderGeometry(r,r,h,count),x,y,z,Math.PI/2);
  const ring = (parent,m,x,y,z,r,w) =>
    part(parent,m,new T.TorusGeometry(r,w,6,80),x,y,z);
  const motor=node('Motor'), rear=node('Rear'), front=node('Front');
  for(const d of [-1,1]){
    // Machined face and recessed hex sockets, inside the crank arms.
    disc(motor,anodized,0,0,d*27.15,56,.45,96);
    ring(motor,alloy,0,0,d*27.5,54,.62);
    ring(motor,recess,0,0,d*27.5,41,1);
    disc(motor,recess,0,0,d*27.7,26,.72);
    ring(motor,anodized,0,0,d*28,21,1);
    for(let j=0;j<6;j++){
      const a=(j+.5)*Math.PI/3, x=47*Math.cos(a),y=47*Math.sin(a);
      disc(motor,alloy,x,y,d*27.75,2.55,.9,16);
      disc(motor,recess,x,y,d*28.3,1.55,.35,6);
    }
  }
  for(const [wheel,fork,x,angle] of [[node('FrontWheel'),front,272,.84],[node('RearWheel'),rear,-289,2.11]]){
    // Recessed axle end caps stay with the fork. Valves travel with the rim.
    for(const d of [-1,1]){
      disc(fork,anodized,x,172,d*35,8,2);
      ring(fork,alloy,x,172,d*36,6.3,.65);
      disc(fork,recess,x,172,d*36.2,3.7,.6,6);
    }
    part(wheel,anodized,new T.CylinderGeometry(1.6,1.25,13,10),131*Math.cos(angle),131*Math.sin(angle),0,0,0,angle-Math.PI/2);
  }
  // Variable-section padded saddle with a narrow nose and a central relief.
  const sections=[[-273,10,3,497],[-268,28,7,497],[-252,35,9,496],[-232,34,10,493],[-205,23,9,490],[-180,13,7,489],[-154,11,6,488],[-141,9,5,488],[-137,2,2,488]];
  const pts=[],idx=[],N=32;
  sections.forEach(([x,w,h,y],i)=>{
    for(let j=0;j<N;j++){
      const a=2*Math.PI*j/N,z=Math.cos(a);
      pts.push(x,y+h*Math.sin(a)*(1-.31*Math.exp(-12*z*z)),w*z);
      if(i){
        const u=(i-1)*N+j,v=(i-1)*N+(j+1)%N;
        idx.push(u,u+N,v,v,u+N,v+N);
      }
    }
  });
  for (let j=1;j<N-1;j++){
    const last=(sections.length-1)*N;
    idx.push(0,j,j+1,last,last+j+1,last+j);
  }
  const saddle=new T.BufferGeometry();
  saddle.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  saddle.setIndex(idx); saddle.computeVertexNormals();
  part(rear,hide,saddle,0,0,0);
  // Pivot collars on the split down tube and upper hinge.
  for (const y of [180,197,397]){
    part(front,anodized,new T.CylinderGeometry(6.3,6.3,6,24),0,y,32);
    part(front,alloy,new T.CylinderGeometry(6.45,6.45,1,24),0,y+2.5,32);
  }
  // Cam lever on the forward half of the upper hinge.
  disc(front,anodized,9,397,25,5.4,21);
  const lever=new T.Group(); lever.position.set(9,397,35); front.add(lever);
  part(lever,anodized,new T.BoxGeometry(27,7,4),12,0,1);
  disc(lever,alloy,0,0,2,5,4);
  disc(lever,recess,0,0,4.2,2.5,.6,6);
  part(lever,alloy,new T.BoxGeometry(14,1,1),15,0,3);
  for(const {parent,material,pos,norm} of batches.values()){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    const mesh=new T.Mesh(g,material);
    mesh.receiveShadow=true;
    parent.add(mesh);
  }
  return lever;
}
