// Vector artwork for the sample page. The text and paths scale together with its OCR region.
export function Transformer(){
  const box=(x:number,y:number,w:number,label:string,fill:string,h=25)=> <g>
    <rect x={x-w/2} y={y} rx="5" width={w} height={h} fill={fill} stroke="#34343b" strokeWidth="1.35"/>
    {label.split('|').map((line,i,lines)=><text x={x} y={y+h/2+4+(i-(lines.length-1)/2)*14} key={line}>{line}</text>)}
  </g>
  const arrow=(d:string)=><path d={d} stroke="#30323b" strokeWidth="1.45" fill="none" markerEnd="url(#tip)"/>
  const block=(x:number,y:number,text:string,fill:string)=> <g>
    {arrow(`M${x} ${y+86} h-78 v-74 h19`)}{arrow(`M${x} ${y+92} v-15`)}{arrow(`M${x} ${y+37} v-12`)}
    {box(x,y,118,'Add & Norm','#f8eba9')}{box(x,y+37,118,text,fill,40)}
  </g>
  return <svg className="architecture" viewBox="0 0 508 503" textAnchor="middle" fontFamily="Arial,sans-serif" fontWeight="500" fontSize="13" fill="#121823" aria-label="Transformer">
    <defs><marker id="tip" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#30323b"/></marker></defs>
    <rect x="52" y="197" width="172" height="192" rx="14" fill="#eceef2" stroke="#353942" strokeWidth="1.4"/>
    <rect x="284" y="105" width="172" height="284" rx="14" fill="#eceef2" stroke="#353942" strokeWidth="1.4"/>
    <text x="33" y="295" fontSize="16">N×</text><text x="477" y="249" fontSize="16">×N</text>
    {[148,380].map((x,i)=><g key={x}>
      {block(x,i?114:206,'Feed|Forward','#a7dcf7')}
      {block(x,298,i?'Masked Multi-Head|Attention':'Multi-Head|Attention','#ffbe80')}
      {arrow(`M${x} 404 V375`)}{arrow(`M${x} 394 h-39 V375`)}{arrow(`M${x} 394 h39 V375`)}
      {arrow(`M${x} 432 V420`)}{arrow(`M${x} 476 V466`)}
      {box(x,432,118,(i?'Output':'Input')+'|Embedding','#f4b6cb',34)}
      <circle cx={x} cy="411" r="9" fill="white" stroke="#252535" strokeWidth="1.5"/><path d={`M${x-8} 411h16 M${x} 403v16`} stroke="#252535" strokeWidth="1.5"/>
      <text x={x} y="490">{i?'Outputs (shifted right)':'Inputs'}</text>
      <g transform={`translate(${i?459:69},411)`}>
        <circle r="14" fill="#dcf4ef" stroke="#152232" strokeWidth="1.5"/><path d="M-12 0Q-6 -19 0 0T12 0" fill="none" stroke="#182638" strokeWidth="1.5"/>
        {arrow(i?'M-14 0 H-69':'M14 0 H69')}<text x={i?7:-18} y="31" fontSize="11">Positional</text><text x={i?7:-18} y="44" fontSize="11">Encoding</text>
      </g>
    </g>)}
    {block(380,206,'Multi-Head|Attention','#ffbe80')}
    {arrow('M148 206 V172 H257 V289 H341 V283')}{arrow('M257 289 H365 V283')}
    {arrow('M380 114 V94')}{box(380,69,118,'Linear','#bdb6ef')}{arrow('M380 69 V57')}{box(380,32,118,'Softmax','#a8e4ae')}{arrow('M380 32 V20')}
    <text x="380" y="13">Output Probabilities</text>
  </svg>
}
