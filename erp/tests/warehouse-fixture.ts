import { Prisma } from '../generated/prisma/client';
import { warehouseDay } from '../src/lib/expiry';

// Synthetic responses to the ERP queries. No driver, credentials or network.
export function fixture() {
  const day = warehouseDay();
  const date = (offset:number)=>new Date(Date.parse(day)+offset*86400000).toISOString().slice(0,10);
  const doc = {id:7,machine:1,name:'Preizkus',day,status:'OSNUTEK'};
  const line = {id:9,slot:4,label:'A1',product:'P001',name:'Test',planned:10,capacity:10,
    stage:2,place:3,loaded:null as number|null,counted:null as number|null,returned:null as number|null};
  const slot = {id:4,label:'A1',product:'P001',name:'Test',capacity:10,active:true,qty:0};
  const lots = [-1,0,7,30].map((n,i)=>({id:i+1,product:'P001',expiry:date(n),precision:'DAN'}));
  const places:Record<number,number[]> = {1:[1,10,8,2],2:[0,0,0,0],3:[0,0,0,0]};
  const stock = (place:number)=>lots.map((l,i)=>({...l,qty:places[place][i]})).filter(l=>l.qty);
  const moves = new Map<string,{kind:string;lot:number;qty:number}>();
  const products = [{id:'P001',naziv:'Test',dobavitelj_rel:{naziv:'Demo'},kategorija:'Test',opomba:null,
    vegan:null,dobavna_cena:new Prisma.Decimal('1.142'),cena_v_avtomatu:new Prisma.Decimal(2)}];
  const save = ({data,where}:any)=>{
    const row={...data,id:where?.id ?? data.id,dobavitelj_rel:data.dobavitelj_rel.connectOrCreate.create};
    if (where) Object.assign(products.find(p=>p.id===where.id)!,row);
    else products.push(row);
    return {id:row.id};
  };
  const tx = {
    izdelek:{findMany:async()=>products,create:save,update:save},
    async $queryRaw(parts:TemplateStringsArray,...args:any[]) {
      const sql=parts.join('?');
      if(sql.includes('AS lastCode')) return [{lastCode:String(products.length)}];
      if(sql.includes('FROM pick_zaklep') || sql.includes("FROM mesta_zaloge WHERE oznaka")) return [{id:1}];
      if(sql.includes('AS openCount')) return [{id:1,name:'Demo',code:'M1',address:'Test',openCount:1}];
      if(sql.includes('AS requestKey')) return [doc];
      if(sql.includes('AS counted')) return [line];
      if(sql.includes('AS active')) return [slot];
      if(sql.includes('FROM pick_skeni') || sql.includes('AS destination')) return [];
      if(sql.includes('AS warehouse')) return stock(1).map(l=>({...l,warehouse:1,productId:l.product,pieces:String(l.qty),place:'Skladišče'}));
      if(sql.includes('AS machineId')) return [{productId:'P001',machineId:null,pieces:String(places[1].reduce((a,b)=>a+b))}];
      if(sql.includes('AS stage') && sql.includes('stanje_zaklep')) return stock(2).map(l=>({...l,stage:2}));
      if(sql.includes('SUM(b.kosov)')) return [{qty:String(places[args[0]].reduce((a,b)=>a+b))}];
      if(sql.includes('FROM stanje_zaklep')) return stock(args[0]);
      const filled = [...moves.values()].filter(m=>m.kind==='POLNITEV');
      if(sql.includes('WITH fills')) return filled.map(m=>({...m,machine:'M1',location:'Demo',name:line.name,
        product:line.product,expiry:lots[m.lot-1].expiry,accuracy:'DAN',filled:day}));
      if(sql.includes('AS lot,kosov AS qty')) return filled;
      throw new Error(sql);
    },
    async $executeRaw(parts:TemplateStringsArray,...args:any[]) {
      const sql=parts.join('?');
      if(sql.includes('INSERT INTO premiki_zaloge')) {
        const [key,kind,lot,qty,from,to]=args;
        if(moves.has(key)||places[from][lot-1]<qty) throw new Error('Invalid movement');
        places[from][lot-1]-=qty;
        places[to][lot-1]+=qty;
        moves.set(key,{kind,lot,qty});
      } else if(sql.includes('SET status')) doc.status=args[0];
      else if(sql.includes('SET nalozeno')) line.loaded=args[0];
      else if(sql.includes('SET preostanek_pred')) line.counted=args[0];
      else if(sql.includes('SET vrnjeno')) line.returned=args[0];
      else if(!sql.includes('SET potrjeno_ob')) throw new Error(sql);
    }
  };
  return {tx,doc,line,slot,places,stock,moves};
}

export function createTestDatabase() {
  const {tx}=fixture();
  return {...tx,$transaction:(fn:Function)=>fn(tx)};
}
