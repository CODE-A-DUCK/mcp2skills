<script>
  import { zipSync, strToU8 } from 'fflate'
  import sample from '../examples/tools.json?raw'
  import { bytes, ingest, filterTools, compileCatalog, defaultBudget, defaultReferenceBudget } from '../src/core/index.ts'

  let raw = $state(sample), filename = $state('tools.json'), source = $state('Example')
  let open = $state(false), picker = $state(), editor = $state()
  let readOnly = $state(false), noDestructive = $state(false), allow = $state(''), deny = $state('')
  let budget = $state(defaultBudget), referenceBudget = $state(defaultReferenceBudget)
  let excluded = $state([]), tab = $state('SKILL.md'), feedback = $state('Copy')
  const size = n => n.toLocaleString('en-US') + ' B'
  const patterns = s => s.split(/[\s,]+/).filter(Boolean)
  const catalog = $derived.by(() => {
    try { return ingest(raw) } catch (e) { return { tools: [], error: e.message } }
  })
  const tools = $derived(filterTools(catalog.tools, {readOnly, noDestructive, allow: patterns(allow), deny: patterns(deny)}))
  const selected = $derived(tools.map(t => t.name).filter(n => !excluded.includes(n)))
  const result = $derived.by(() => {
    try { return compileCatalog(catalog, {selected, budget: budget ?? 0, referenceBudget: referenceBudget ?? 0}) }
    catch (e) { return {error: catalog.error || e.message} }
  })
  const stats = $derived(result.stats)
  const sizes = $derived(stats?.groups.map(g => g.withSkillBytes) ?? [])
  const active = $derived(Object.hasOwn(result.files ?? {}, tab) ? tab : 'SKILL.md')
  function load(text, name = 'tools.json') {
    raw = text
    filename = name
    source = name === 'tools.json' ? 'JSON' : 'File'
    excluded = []
  }
  async function file(f) {
    if (f) load(await f.text(), f.name)
  }
  async function paste() {
    open = true
    try { load(await navigator.clipboard.readText()) }
    catch { editor?.focus(); editor?.select() }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(result.files[active]); feedback = 'Copied' }
    catch { feedback = 'Copy failed' }
    setTimeout(() => feedback = 'Copy', 1500)
  }
  function download() {
    const zip = zipSync(Object.fromEntries(Object.entries(result.files).map(([k,v]) => [k,strToU8(v)])))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([zip], {type:'application/zip'}))
    a.download = 'mcp-tools.zip'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
</script>

<main class="mx-auto max-w-[1200px] px-[3%] pb-12">
  <header class="row h-18 border-b border-[#38383a]"><strong class="text-xl tracking-tight">mcp2skills</strong></header>
  <h1>MCP tools. One skill.</h1>
  <p class="mb-6 text-base">Choose your tools and download a runnable skill. Your JSON stays in this browser.</p>
  <section>
    <div class="row mb-3"><h2>Tool catalog</h2><button onclick={() => { load(''); open = true }}>Clear</button></div>
    <div class="flex flex-wrap items-center gap-3">
      <button class="catalog" aria-expanded={open} onclick={() => open = !open} ondragover={e => e.preventDefault()} ondrop={e => {e.preventDefault(); file(e.dataTransfer.files[0])}}>
        <i class="ri-braces-line"></i><span class="min-w-0 flex-1 truncate">{filename}<small>{source} · {size(bytes(raw))} · Drop JSON here</small></span><i class={open ? 'ri-arrow-up-s-line':'ri-arrow-down-s-line'}></i>
      </button>
      <button class="secondary" id="paste" onclick={paste}>Paste JSON</button>
      <button class="primary" id="inspect" onclick={() => picker.click()}><i class="ri-upload-2-fill"></i> Choose file</button>
      <input hidden type="file" accept=".json,application/json" bind:this={picker} onchange={() => { file(picker.files[0]); picker.value = '' }}>
    </div>
    {#if open}<textarea bind:this={editor} aria-label="MCP tools/list JSON" value={raw} oninput={e => load(e.currentTarget.value)} spellcheck="false"></textarea>{/if}
  </section>
  <div class="my-6 grid items-start gap-6 md:grid-cols-[1.45fr_1fr]">
    <section>
      <div class="row"><h2>Tools <small>{selected.length} / {catalog.tools.length}</small></h2><div><button onclick={() => excluded = []}>All</button><button onclick={() => excluded = tools.map(t => t.name)}>None</button></div></div>
      <div class="my-3 flex flex-wrap gap-5"><label><input type="checkbox" bind:checked={noDestructive}>Exclude destructive</label><label><input type="checkbox" bind:checked={readOnly}>Read-only</label></div>
      <details class="mb-4"><summary><i class="ri-filter-3-line"></i> Name filters</summary>
        <input placeholder="Allow · repos_*" aria-label="Allow" bind:value={allow}>
        <input placeholder="Deny · *_delete" aria-label="Deny" bind:value={deny}>
      </details>
      {#each tools as tool (tool.name)}
        <label class="tool"><input type="checkbox" checked={!excluded.includes(tool.name)} onchange={e => excluded = e.currentTarget.checked ? excluded.filter(n => n !== tool.name) : [...excluded, tool.name]}>
          <span><b>{tool.name}</b><small>{tool.summary}</small></span></label>
      {/each}
    </section>
    <aside>
      <h2>SKILL.md budget</h2>
      <div class="my-3 flex rounded-xl bg-[#171719] p-1">{#each [1,2,4,8] as n}<button class={["preset", {primary: budget === n*1024}]} onclick={() => budget = n*1024}>{n} KiB</button>{/each}</div>
      <label class="row">Byte limit<input type="number" min="1" bind:value={budget}></label>
      <label class="row mt-2">Bytes per reference<input type="number" min="1" bind:value={referenceBudget}></label>
      {#each stats?.warnings ?? [] as warning}<p class="mt-2 text-sm">{warning}</p>{/each}
      {#if stats}

        <h2 class="mt-6 mb-3">File sizes</h2>
        {#each [['Input JSON', stats.inputBytes], ['SKILL.md', stats.skillBytes]] as [title,count]}
          <div class="row">{title}<b>{size(count)}</b></div>
          <div class="bar"><div style:width={Math.min(100,count/stats.inputBytes*100)+'%'}></div></div>
        {/each}
        <div class="row">With one group<b>{sizes.length > 1 ? Math.min(...sizes).toLocaleString('en-US') + '–' : ''}{size(Math.max(...sizes))}</b></div>
        <div class="row my-2">All references<b>{size(stats.referenceBytes)}</b></div>
        <div class="row">scripts/call.mjs<b>{size(stats.runnerBytes)}</b></div>
        <button class="primary mt-5 w-full" onclick={download}><i class="ri-download-2-fill"></i> Download ZIP</button>
      {:else}<p class="mt-5" role="alert">{raw ? result.error : 'Paste JSON or choose a file.'}</p>{/if}
    </aside>
  </div>
  {#if result.files}
    <article>
      <h2>File preview</h2>
      <div class="my-4 flex flex-wrap gap-2">{#each Object.keys(result.files) as path}<button class={["secondary", {primary: active === path}]} onclick={() => tab = path}>{path}</button>{/each}</div>
      <div class="preview">
        <div class="row px-4 pt-3">
          <small>{size(bytes(result.files[active]))}</small>
          <button id="copy" title="Copy {active}" onclick={copy}><i class="ri-file-copy-line"></i> {feedback}</button>
        </div>
        <pre>{result.files[active]}</pre>
      </div>
    </article>
  {/if}
</main>
