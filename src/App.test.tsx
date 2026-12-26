import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,within,waitFor} from '@testing-library/react'
import App from './App'
import {parsePreset} from './preset'

afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()})
const button=(name:string)=>screen.getByRole('button',{name})
const click=(name:string)=>fireEvent.click(button(name))

describe('PaperCraft Studio',()=>{
  it('switches the whole interface between 中文 / EN',()=>{
    render(<App/>);click('中文 / EN')
    expect(screen.getByRole('heading',{name:'SuperAI PaperCraft Studio'})).toBeTruthy()
    expect(button('Run job')).toBeTruthy();expect(screen.getByText('Job progress')).toBeTruthy()
    click('中文 / EN');expect(button('开始运行')).toBeTruthy()
  })
  it('keeps Demo usable when the default Live bridge is offline',async()=>{
    const fetchSpy=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('offline'))
    render(<App/>)
    await act(async()=>{click('实时')})
    expect(fetchSpy.mock.calls[0][0]).toBe('http://127.0.0.1:8787/api/health')
    expect(button('演示').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(/无法连接本地服务/)).toBeTruthy()
    expect(screen.getByText(/我们提出了一种/)).toBeTruthy()
  })
  it('connects Live without saving a URL and identifies the offline simulator',async()=>{
    vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({status:'ok',upstream:'mock'}))
    render(<App/>)
    await act(async()=>{click('实时')})
    expect(button('实时').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('实时服务 · 模拟数据')).toBeTruthy()
    click('演示');expect(screen.getByText(/我们提出了一种/)).toBeTruthy()
  })
  it('switches reader layouts and synchronizes OCR selections in both directions',()=>{
    render(<App/>)
    click('原文');expect(screen.queryByText('译文预览')).toBeNull()
    click('译文');expect(screen.queryByText('原文预览')).toBeNull()
    click('双栏对照');click('原文定位 7')
    expect(screen.getByText(/编码器|循环神经网络/).closest('[role=button]')?.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByText(/我们提出了一种/));expect(button('原文定位 4').getAttribute('aria-pressed')).toBe('true')
    click('下一页');expect(screen.getByText(/研究背景/)).toBeTruthy()
  })
  it('runs a paginated demo through intermediate stages to a Markdown export preview',()=>{
    vi.useFakeTimers();render(<App/>)
    fireEvent.change(screen.getByLabelText('页码范围'),{target:{value:'2-3'}})
    click('开始运行');expect(button('停止任务')).toBeTruthy()
    act(()=>vi.advanceTimersByTime(6000));expect(screen.getByRole('progressbar').getAttribute('value')).toBe('50')
    expect(screen.getByText(/研究背景/)).toBeTruthy()
    act(()=>vi.advanceTimersByTime(6100));expect(screen.getByText('已完成')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:/Markdown.*md/}));expect(button('下载 Markdown')).toBeTruthy()
  })
  it('discards an unsaved settings draft on Escape',()=>{
    render(<App/>);click('设置')
    const field=screen.getByLabelText('本地上游 URL')
    fireEvent.change(field,{target:{value:'http://localhost'}})
    fireEvent.keyDown(field,{key:'Escape'})
    expect(screen.queryByRole('dialog')).toBeNull()
    click('设置');expect((screen.getByLabelText('本地上游 URL') as HTMLInputElement).value).toBe('')
  })
  it('keeps a cancelled demo stopped after its original completion time',()=>{
    vi.useFakeTimers();render(<App/>);click('开始运行')
    act(()=>vi.advanceTimersByTime(2400));click('停止任务')
    act(()=>vi.advanceTimersByTime(12000))
    expect(screen.getByText('已停止')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('value')).toBe('20')
  })
  it('opens and saves empty settings without persisting credentials',()=>{
    const fetchSpy=vi.spyOn(globalThis,'fetch')
    render(<App/>);click('设置');const dialog=screen.getByRole('dialog')
    const inputs=dialog.querySelectorAll<HTMLInputElement>('input[type=password],input[type=url]')
    expect(inputs.length).toBeGreaterThan(9);inputs.forEach(input=>expect(input.value).toBe(''))
    fireEvent.click(within(dialog).getByText('保存设置'));expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('设置已保存')).toBeTruthy();expect(fetchSpy).not.toHaveBeenCalled()
  })
  it('opens the localized command palette and shortcut help from the keyboard',()=>{
    render(<App/>)
    fireEvent.keyDown(window,{key:'k',ctrlKey:true})
    expect(screen.getByRole('dialog',{name:'命令面板'})).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('dialog',{name:'命令面板'}),{key:'Escape'})
    fireEvent.keyDown(window,{key:'?'})
    expect(screen.getByRole('dialog',{name:'快捷键'})).toBeTruthy()
  })
})


describe('Power-user tools', () => {
  const preset = {version:1, name:'Reader', config:{renderMode:'bilingual', pageIndexes:[2,3]}}
  it('rejects invalid envelopes, unknown fields and incorrectly typed or out-of-range options', () => {
    for (const value of [null, [], {...preset, version:2}, {...preset, name:' '}, {...preset, extra:true},
      ...[{}, [], {window:0}, {window:1.5}, {dpi:601}, {pageIndexes:[0]}, {pageIndexes:[]},
        {workflow:'unsupported'}, {ocrBackend:false}, {renderMode:'mixed'}, {footnotesMode:'on'},
        {targetLanguage:42}, {withAnchored:'false'}, {window:3, fileId:'other'}, {window:3, unknown:true}]
        .map(config => ({...preset,config}))]) {
      expect(() => parsePreset(value)).toThrow()
    }
    expect(parsePreset(preset)).toEqual(preset)
  })

  it('keeps invalid imports open with an error, applies a valid preset, and exports only pipeline JSON', async () => {
    render(<App/>);click('中文 / EN');click('JSON presets')
    const input=screen.getByLabelText('Preset file')
    const load=(text:string)=>fireEvent.change(input,{target:{files:[new window.File([text],'profile.json')]}})
    load('{')
    expect((await screen.findByRole('alert')).textContent).toMatch(/Invalid preset JSON/)
    expect((screen.getByLabelText('Render mode') as HTMLSelectElement).value).toBe('replace')
    expect((screen.getByLabelText('Page range') as HTMLInputElement).value).toBe('')
    load(JSON.stringify({...preset,config:{pageIndexes:[7]}}))
    expect((await screen.findByRole('alert')).textContent).toMatch(/exceed/)
    load(JSON.stringify(preset))
    await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
    expect((screen.getByLabelText('Render mode') as HTMLSelectElement).value).toBe('bilingual')
    const range=screen.getByLabelText('Page range') as HTMLInputElement
    expect(range.value).toBe('2,3')
    fireEvent.change(range,{target:{value:'3-4'}})
    click('JSON presets')
    const createObjectURL=vi.fn((_data:Blob)=>'blob:local')
    vi.stubGlobal('URL',class extends URL { static createObjectURL=createObjectURL; static revokeObjectURL=vi.fn() })
    const download=vi.spyOn(window.HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
    click('Export JSON')
    expect(download).toHaveBeenCalledOnce()
    const exported=await new Promise<string>((resolve,reject)=>{
      const reader=new window.FileReader()
      reader.onload=()=>resolve(String(reader.result));reader.onerror=reject
      reader.readAsText(createObjectURL.mock.calls[0][0])
    })
    const data=parsePreset(JSON.parse(exported))
    expect(data.config).toMatchObject({renderMode:'bilingual',pageIndexes:[3,4]})
    expect(data.config).not.toHaveProperty('fileId')
  })

  it('ignores Enter on an empty palette result and restores focus on Escape', () => {
    render(<App/>)
    const trigger = button('快捷键')
    trigger.focus()
    fireEvent.keyDown(trigger, {key:'k', ctrlKey:true})
    const search = screen.getByRole('combobox', {name:'搜索命令'})
    fireEvent.change(search, {target:{value:'no-such-command'}})
    fireEvent.keyDown(search, {key:'ArrowDown'})
    fireEvent.keyDown(search, {key:'Enter'})
    expect(within(screen.getByRole('dialog', {name:'命令面板'})).getByRole('status').textContent).toBe('没有匹配的命令')
    fireEvent.keyDown(search, {key:'Escape'})
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('navigates, filters and executes localized commands without stacking dialogs or intercepting edits', () => {
    render(<App/>)
    const key=(key:string,ctrlKey=false)=>fireEvent.keyDown(window,{key,ctrlKey})
    key('k',true);key('ArrowUp');key('Enter')
    expect(button('Run job')).toBeTruthy()
    key('?');expect(screen.getByRole('dialog',{name:'Quick shortcuts'})).toBeTruthy();key('Escape')
    const field=screen.getByLabelText('Page range')
    fireEvent.keyDown(field,{key:'?'});fireEvent.keyDown(field,{key:'k',ctrlKey:true})
    expect(screen.queryByRole('dialog')).toBeNull()
    key('K',true);key('ArrowDown');key('Enter')
    expect(screen.getByRole('dialog',{name:'Batch submission'})).toBeTruthy();key('Escape')
    key('k',true)
    const search=screen.getByRole('combobox',{name:'Search commands'})
    expect(document.activeElement).toBe(search)
    fireEvent.change(search,{target:{value:'preset'}})
    fireEvent.click(within(screen.getByRole('listbox',{name:'Commands'})).getByRole('option',{selected:true}))
    expect(screen.getByRole('dialog',{name:'JSON presets'})).toBeTruthy()
    key('k',true);expect(screen.getAllByRole('dialog')).toHaveLength(1)
    key('Escape');expect(screen.queryByRole('dialog')).toBeNull()
  })

  const addFiles=async (...names:string[])=>{
    const files=names.map(name=>new File(['%PDF-'],name))
    await act(async()=>{fireEvent.change(document.querySelector('.pipeline input[type=file]')!,{target:{files}})})
  }
  it('keeps simultaneous demo uploads distinct and does not requeue cleared documents', async () => {
    const fetchSpy=vi.spyOn(globalThis,'fetch')
    render(<App/>);click('中文 / EN')
    await addFiles('one.pdf','two.pdf');click('Batch submit (3)');click('Submit queue (3)')
    expect(within(screen.getByRole('dialog')).getAllByText('Completed')).toHaveLength(3)
    click('Clear completed');fireEvent.keyDown(window,{key:'Escape'})
    await addFiles('three.pdf');click('Batch submit (1)')
    expect(within(screen.getByRole('dialog')).getByText('three.pdf')).toBeTruthy()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('tracks Live batch completion, clears only successes and retries only the failed file', async () => {
    const first={jobId:'one',status:'queued',artifacts:{}}
    const second={jobId:'two',status:'queued',artifacts:{}}
    const fetchSpy=vi.spyOn(globalThis,'fetch')
      .mockResolvedValueOnce(Response.json({status:'ok',upstream:'mock'}))
      .mockResolvedValueOnce(Response.json({fileId:'a',pageCount:3}))
      .mockResolvedValueOnce(Response.json({fileId:'b',pageCount:4}))
      .mockResolvedValueOnce(Response.json({jobs:[first,second]},{status:201}))
      .mockResolvedValueOnce(Response.json([{...second,status:'failed'},{...first,status:'completed'}]))
      .mockResolvedValueOnce(Response.json({jobs:[{...second,jobId:'retry',status:'completed'}]},{status:201}))
    render(<App/>);click('中文 / EN');await act(async()=>{click('Live')})
    await addFiles('one.pdf','two.pdf')
    fireEvent.change(screen.getByLabelText('Page range'),{target:{value:'1-2'}})
    click('Batch submit (2)');await act(async()=>{click('Submit queue (2)')})
    expect(fetchSpy.mock.calls[3][0]).toMatch(/\/api\/batch$/)
    expect(JSON.parse(String(fetchSpy.mock.calls[3][1]?.body))).toMatchObject([
      {fileId:'a',pageIndexes:[1,2]}, {fileId:'b',pageIndexes:[1,2]},
    ])
    expect(fetchSpy.mock.calls[4][0]).toMatch(/\/api\/jobs$/)
    const dialog=within(screen.getByRole('dialog'))
    expect(dialog.getByText('Completed')).toBeTruthy();expect(dialog.getByText('Failed')).toBeTruthy()
    click('Clear completed');expect(dialog.queryByText('one.pdf')).toBeNull()
    await act(async()=>{click('Retry two.pdf')})
    expect(JSON.parse(String(fetchSpy.mock.calls[5][1]?.body))).toMatchObject([{fileId:'b'}])
    expect(dialog.getByText(/2 attempts/)).toBeTruthy();expect(dialog.getByText('Completed')).toBeTruthy()
  })
})
