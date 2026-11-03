/* Pulse EQ 13.6 — biblioteca, pesquisa por tipo e reprodução sem trocar de aba. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const typeButtons = [...document.querySelectorAll('[data-type]')];
  const typeNames = {track:'Música',playlist:'Playlist',album:'Álbum',artist:'Artista'};
  const typeMessages = {track:'músicas',album:'álbuns',playlist:'playlists'};
  const URL_PATTERN = /^https:\/\/open\.spotify\.com\/(track|album|playlist|artist)\/[A-Za-z0-9]+$/;
  let view = 'library', kind = 'track', spotifyId = null;
  let searchTimer = null, requestId = 0, currentQuery = '';
  let actionTimer;
  const validItem = item => item && typeof item.url === 'string' && URL_PATTERN.test(item.url);
  function status(message) { $('empty').textContent = message; $('empty').hidden = false; }
  function action(message, error=false) {
    const box=$('action-note');box.textContent=message;box.classList.toggle('error',error);box.hidden=false;
    clearTimeout(actionTimer);actionTimer=setTimeout(()=>box.hidden=true,error?6500:3500);
  }
  function render(items, empty) {
    const container = $('results');container.replaceChildren();
    const unique=new Set();
    for (const item of items || []) {
      if (!item || typeof item.title!=='string' || !item.title.trim()) continue;
      const key=item.url || `${item.type}/${item.title}/${item.subtitle}`;
      if (unique.has(key)) continue;unique.add(key);
      const row=document.createElement('div');row.className='item';row.setAttribute('role','listitem');
      const open=document.createElement('button');open.type='button';open.className='item-link';
      open.setAttribute('aria-label',`Abrir ${item.title} no Spotify`);open.title='Abrir no Spotify Web';
      const art=document.createElement('span');art.className='art';
      if (typeof item.cover==='string' && /^https:\/\//.test(item.cover)) {
        const img=document.createElement('img');img.src=item.cover;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
        img.onerror=()=>{img.remove();art.textContent='♫';};art.append(img);
      } else art.textContent=item.type==='playlist'?'≡':item.type==='album'?'▣':'♫';
      const texts=document.createElement('span');texts.className='texts';
      const name=document.createElement('span');name.className='name';name.textContent=item.title;
      const subtitle=document.createElement('span');subtitle.className='subtitle';subtitle.textContent=item.subtitle || typeNames[item.type] || '';
      texts.append(name,subtitle);open.append(art,texts);
      open.addEventListener('click',()=>void openItem(item));row.append(open);
      if (validItem(item) && item.type!=='artist') {
        const play=document.createElement('button');play.className='play-item';play.type='button';
        play.title=`Tocar ${item.title} sem trocar de aba`;
        play.setAttribute('aria-label',`Tocar ${item.title}`);
        play.innerHTML='<svg class="play-symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5 20 12 8 19.5Z"/></svg><svg class="busy-symbol" hidden viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>';
        play.addEventListener('click',()=>void playItem(item,play));row.append(play);
      } else {
        const arrow=document.createElement('span');arrow.className='chevron';arrow.textContent='›';row.append(arrow);
      }
      container.append(row);
    }
    $('empty').hidden=container.children.length>0;
    if (!$('empty').hidden) status(empty || 'Nenhum item disponível nesta seção.');
  }
  async function spotify() {
    if (Number.isInteger(spotifyId)) {
      try { const tab = await chrome.tabs.get(spotifyId); if (tab?.url?.startsWith('https://open.spotify.com/')) return spotifyId; }
      catch (_) {}
    }
    const result=await UI.findSpotify();spotifyId=result.selected?.id || null;return spotifyId;
  }
  async function openItem(item) {
    if (!validItem(item)) return action('Este item não tem um link disponível.',true);
    if (!await spotify()) return action('Abra o Spotify Web em uma aba.',true);
    try { await chrome.tabs.update(spotifyId,{url:item.url,active:true}); }
    catch (err) {action('Não foi possível abrir no Spotify: '+(err.message || err),true);}
  }
  async function playItem(item,button) {
    if (!validItem(item) || item.type==='artist') return action('Este item não pode ser reproduzido diretamente.',true);
    if (!await spotify()) return action('Abra o Spotify Web em uma aba para reproduzir.',true);
    button.disabled=true;button.classList.add('loading');
    action(`Preparando ${item.type==='track'?'a música':'a reprodução'} no Spotify...`);
    try {
      // O worker faz a navegação somente na aba já aberta do Spotify. NÃO muda de aba.
      const response=await chrome.runtime.sendMessage({target:'worker',type:'PLAY_ITEM',tabId:spotifyId,item:{type:item.type,url:item.url,title:item.title}});
      if (!response?.ok) throw new Error(response?.error || 'O Spotify não aceitou a reprodução.');
      action(response.verified ? 'Reproduzindo no Spotify Web.' : 'Play enviado ao Spotify Web. Confira se a música iniciou.');
    } catch (err) {action('Falha ao reproduzir: '+(err.message || err),true);}
    finally {button.disabled=false;button.classList.remove('loading');}
  }
  async function recent() {
    const stored=await chrome.storage.local.get('pulseRecentTracks');
    const local=Array.isArray(stored.pulseRecentTracks)?stored.pulseRecentTracks:[];
    const remote=spotifyId?await UI.command(spotifyId,'RECENT'):{ok:false};
    $('source-label').textContent='Itens recentes visíveis e músicas detectadas localmente.';
    render([...(remote?.ok?remote.items:[]),...local],'Nenhum recente disponível. Reproduza músicas ou visite a página inicial do Spotify.');
  }
  async function library() {
    $('source-label').textContent='Itens carregados em Sua Biblioteca do Spotify Web.';
    if (!spotifyId) return render([],'Abra o Spotify Web para visualizar sua biblioteca.');
    const result=await UI.command(spotifyId,'LIBRARY');
    if (!result?.ok) return render([],result?.error || 'Não foi possível consultar a biblioteca.');
    render(result.items,'Abra “Sua Biblioteca” no Spotify para carregar mais itens e clique em Atualizar.');
  }
  async function results() {
    $('source-label').textContent=`Resultados de ${typeMessages[kind]} disponíveis no Spotify Web.`;
    if (!spotifyId) return render([],'Abra o Spotify Web para pesquisar.');
    const res=await UI.command(spotifyId,'SEARCH_RESULTS',{kind,query:currentQuery});
    if (!res?.ok) return render([],res?.error || 'Não foi possível consultar a busca.');
    if (res.loading) {
      render([],`Carregando ${typeMessages[kind]} no Spotify...`);
      return 0;
    }
    render((res.items||[]).filter(item=>item.type===kind),`Nenhum resultado de ${typeMessages[kind]} visível. Tente outra busca ou atualize.`);
    return $('results').children.length;
  }
  async function refresh() {
    const id=++requestId;
    await spotify();
    if(id!==requestId)return;
    if(view==='recent')return recent();
    if(view==='library')return library();
    if(currentQuery) return startSearch(currentQuery);
    return results();
  }
  async function startSearch(query) {
    if(searchTimer)clearTimeout(searchTimer);
    currentQuery=String(query||'').trim().slice(0,120);
    if(!currentQuery) return status('Digite o nome de uma música, álbum ou playlist.');
    const id=++requestId;
    if(!await spotify()) return status('Abra o Spotify Web para pesquisar.');
    status(`Pesquisando ${typeMessages[kind]} no Spotify...`);$('results').replaceChildren();
    const response=await UI.command(spotifyId,'SEARCH',{query:currentQuery,kind});
    if(id!==requestId)return;
    if(!response?.ok)return status(response?.error || 'A pesquisa não pôde ser iniciada.');
    let attempts=0;
    const poll=async()=>{
      if(id!==requestId || view!=='search')return;
      attempts++;
      try {const count=await results();if(count>0)return;} catch(_){}
      if(attempts<16) searchTimer=setTimeout(poll,600);
      else status(`O Spotify não disponibilizou ${typeMessages[kind]} nessa busca. Tente outra expressão ou confira a página do Spotify.`);
    };
    searchTimer=setTimeout(poll,600);
  }
  viewButtons.forEach(btn=>btn.addEventListener('click',()=>{
    view=btn.dataset.view;for(const b of viewButtons)b.classList.toggle('selected',b===btn);
    $('search-form').hidden=view!=='search';$('search-types').hidden=view!=='search';
    if(searchTimer)clearTimeout(searchTimer);
    void refresh().catch(err=>status(err.message));
  }));
  typeButtons.forEach(btn=>btn.addEventListener('click',()=>{
    kind=btn.dataset.type;for(const b of typeButtons)b.classList.toggle('selected',b===btn);
    if(searchTimer)clearTimeout(searchTimer);
    void refresh().catch(err=>status(err.message));
  }));
  $('search-form').addEventListener('submit',(event)=>{
    event.preventDefault();const query=$('search-query').value.trim();
    void startSearch(query).catch(err=>status(err.message));
  });
  $('refresh').addEventListener('click',()=>void refresh().catch(err=>status(err.message)));
  void refresh().catch(err=>status(err.message));
})();
