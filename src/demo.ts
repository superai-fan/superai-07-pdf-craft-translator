import type {StreamedParagraph, TranslationJobRequest, TranslationJobStatus} from './contract'
import {extension, type Format} from './model'

export const authors='A. Vaswani, N. Shazeer, N. Parmar et al.'
export const metadata={title:'Attention Is All You Need',authors:[{name:authors}],language:'en',description:'NeurIPS 2017 · arXiv:1706.03762'}
export const equation=String.raw`\mathrm{Attention}(Q,K,V)=\mathrm{softmax}\!\left(\frac{QK^{\mathsf T}}{\sqrt{d_k}}\right)V`
const sections = [
  ['1   Introduction','1   引言','Recurrent neural networks have long dominated sequence modeling. The Transformer instead connects distant positions directly through attention, without a recurrent state.','循环神经网络长期以来一直是序列建模的主流方法。Transformer 则通过注意力机制直接连接序列中的不同位置，无需依赖循环状态。'],
  ['2   Background','2   研究背景','A recurrent layer computes one hidden state per step. Each state depends on its predecessor, limiting how much of the sequence can be processed in parallel.','循环层在每个时间步计算一个隐藏状态。每个状态都依赖于前一个状态，因此限制了序列并行处理的程度。'],
  ['3   Model Architecture','3   模型架构','The encoder produces a continuous representation of the input. A decoder uses this representation and previously generated tokens to predict the next symbol.','编码器生成输入的连续表示。解码器依据这一表示和先前生成的词元来预测下一个符号。'],
  ['4   Self-Attention','4   自注意力机制','Every position can attend to every other position in a single layer. This short path makes it easier to learn dependencies between widely separated words.','在单层网络内，每个位置都能关注其他任意位置。这种短路径使模型更容易学习相距较远的词语之间的依赖关系。'],
  ['5   Training','5   模型训练','We batch sentence pairs by approximate sequence length and apply dropout to the output of each sublayer before the residual addition and normalization.','我们按照相近的序列长度对句子对进行分批，并在残差相加和归一化之前对每个子层的输出应用随机失活。'],
  ['6   Results','6   实验结果','The larger model improves translation quality in both language pairs. We compare the base and large configurations using tokenized BLEU scores.','较大的模型在两个语言对上均改善了翻译质量。我们使用分词后的 BLEU 分数比较基础配置和大型配置。']
]
export const outline=sections.map(([en,zh])=>({en,zh}))
const details=[
  ['Scaled dot-product attention','缩放点积注意力'],
  ['Sequence transduction','序列转换'],
  ['Encoder and decoder stacks','编码器与解码器堆栈'],
  ['Parallel computation','并行计算'],
  ['Learning rate schedule','学习率调度'],
  ['Machine translation','机器翻译']
]
const table='| Model | EN–DE | EN–FR |\n|:---|---:|---:|\n| Base | 27.3 | 38.1 |\n| Big | 28.4 | 41.8 |'
export function demoPage(n:number,r:TranslationJobRequest):StreamedParagraph[]{
  const page={pageIndex:n,width:1200,height:1884,renderDpi:300}
  const [heading,translated,body,translation]=sections[n-1]
  const source=r.renderMode==='source'||r.targetLanguage==='en'||r.workflow==='pdf_extract_pcex'
  const items:StreamedParagraph[]=[]
  function add(key:string,y:number,h:number,en:string,zh=en,left=93,right=1107){
    const text=source || (!r.withAnchored && ['figure','table'].includes(key)) ? en : zh
    items.push({id:`${n}-${key}`,channel:key==='note'?'footnote':'body',original:en,text,regions:[{page,bbox:[left,y,right,y+h],sourceOrderInPage:items.length}]})
  }
  if(n===1){
    add('title',75,99,'# Attention Is All You Need','# 注意力就是你所需要的一切',55,1145)
    add('authors',182,60,authors)
    add('heading',275,62,'## Abstract','## 摘要')
    add('abstract',352,278,'We introduce the Transformer, a network architecture built entirely on attention. By removing recurrence and convolution, the model enables parallel training and achieves strong results on two machine translation tasks.','我们提出了一种全新的网络架构 Transformer，它完全基于注意力机制，摒弃了循环和卷积结构。该模型支持并行训练，并在两项机器翻译任务中取得了优异的表现。',76,1124)
    add('figure',667,675,'Figure 1: The Transformer model architecture.','图 1：Transformer 模型架构。',174,1026)
    add('section',1380,66,'## '+heading,'## '+translated)
    add('body',1454,214,body,translation)
    add('math',1682,100,`$$${equation}$$`)
  } else {
    add('title',90,118,'# '+heading,'# '+translated)
    add('body',240,270,body,translation)
    add('heading',545,80,`## ${n}.1   ${details[n-1][0]}`,`## ${n}.1   ${details[n-1][1]}`)
    add('more',653,280,'Each head projects the queries, keys and values into a separate subspace. The weighted values are concatenated and projected once more to form the output.','每个注意力头都将查询、键和值投射到独立的子空间。将加权后的值拼接起来，再进行一次投影，即可得到最终输出。')
    add('math',940,140,n===5?'$$lrate=d_{model}^{-0.5} \\min(s^{-0.5},s\\cdot w^{-1.5})$$':`$$${equation}$$`)
    add('table',1160,290,table,table.replace('Model','模型').replace('Base','基础版').replace('Big','大型版'))
    add('caption',1485,92,'Table 1: Translation quality (BLEU).','表 1：翻译质量（BLEU）。')
  }
  if (r.footnotesMode!=='off') add('note',1796,49,'[1] Here, dₖ is the dimension of each key vector.','[1] 这里，dₖ 表示每个键向量的维度。')
  return items
}
export const demoItems=(r:TranslationJobRequest)=>(r.pageIndexes??[1,2,3,4,5,6]).flatMap(n=>demoPage(n,r))
export function simulate(r:TranslationJobRequest,percent:number):TranslationJobStatus {
  const totalWords=(r.pageIndexes?.length??6)*804
  const ratio=r.workflow.startsWith('pdf_')?Math.min(percent/32,1)*totalWords/4824:0
  const status=percent===100?'completed':percent<6?'preflight':percent<32?'extracting':percent<91?'translating':'rendering'
  return {jobId:'demo',workflow:r.workflow,status,progressPercent:percent,processedWords:Math.floor(totalWords*percent/100),totalWords,
    metering:{inputTokens:Math.ceil(12846*ratio),outputTokens:Math.ceil(4352*ratio)},artifacts:{},createdAt:new Date(0).toISOString(),updatedAt:new Date(percent*120).toISOString()}
}
export const markdown=(ps:StreamedParagraph[],r:TranslationJobRequest)=>ps.map(p=>{
  const bilingual=r.renderMode.startsWith('bilingual') && p.original && p.original!==p.text
  if(!bilingual)return p.text
  return p.original+(r.submitKind==='append_text'?'  \n':'\n\n')+p.text
}).join('\n\n')
export function demoDownload(format:Format,name:string,ps:StreamedParagraph[],r:TranslationJobRequest){
  const content=format==='pcex'?JSON.stringify({demo:true,metadata,request:r,paragraphs:ps},null,2):markdown(ps,r)
  const blob=new Blob([content],{type:format==='pcex'?'application/json':'text/markdown;charset=utf-8'})
  const link=document.createElement('a');link.href=URL.createObjectURL(blob)
  link.download=`${name.replace(/\.[^.]+$/,'')}.${format==='pcex'?'pcex.json':extension(format)}`
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
