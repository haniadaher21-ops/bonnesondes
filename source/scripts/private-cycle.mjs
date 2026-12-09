import { createHash } from 'node:crypto';
import { constants, cpSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { canonicalUrl, editionItems, parisDate, playlistQuota } from '../editorial/edition.mjs';
import { emptyTasteProfile, normalizeTasteProfile } from '../editorial/taste-profile.mjs';
import { readRunnerProfile, syncRpc } from '../private-sync/client.mjs';
import { collectAlbumCatalogues, readPublicPage } from './album-catalogues.mjs';
import {enrichRadioTracklists} from './mix-tracklists.mjs';
import { collectYouTubeMixes } from './youtube-mixes.mjs';
import {collectRecentLives} from './recent-lives.mjs';
import { enrichAlbumSoundsLike } from './album-sounds-like.mjs';
import { enrichAlbumReviews } from './album-review-quotes.mjs';
import { collectEditorialEndorsements } from './editorial-endorsements.mjs';
import { collectMusicPress, matchMusicPress } from './music-press.mjs';
import { discover } from './discovery.mjs';
import { legacyEdition, legacyItems, publishedFile, readJson, readRecommendationHistory } from './editorial-files.mjs';
import {filterConflictingDates} from './release-metadata.mjs';
import { verifyAlbums, verifyLives, normalized } from './weekly-evidence.mjs';
import { weeklyShortlist } from './weekly-ranking.mjs';
import { compareWeeklyWeighted, refreshPublicMetadata } from './weighted-weekly.mjs';
import { editorialEndorsement } from './recommendation-policy.mjs';
import {albumStyleFit} from './editorial-work-score.mjs';
import {publicProviderFetcher} from './provider-policy.mjs';
import {observationReport,renderObservation} from './observation-report.mjs';
import { editionForCycle, publicationDecision, publicEdition, rollCandidates } from './automation-policy.mjs';

const isoDateForAudit=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
const root = fileURLToPath(new URL('../',import.meta.url));

// Only fixed technical categories and aggregate quota deficits may leave the private runner.
// Never log provider error messages, candidate names, URLs, scores or profile revisions here.
export async function privateCycle(options = {}) {
  const env = options.env ?? process.env;
  const mode = options.mode ?? 'observe';
  const diagnostics = env.GITHUB_ACTIONS === 'true' && mode !== 'collect';
  let stage = 'initialization';
  const mark = value => { stage = value; };
  const emit = value => { if (diagnostics) process.stdout.write('Draft diagnostic: '+JSON.stringify(value)+'\n'); };
  try {
    const result = await runPrivateCycle(options, mark);
    const reasons = new Map([
      ['Profil pondéré indisponible','weighted-profile-unavailable'],
      ['Classement pondéré indisponible','weighted-ranking-unavailable'],
      ['Quotas insuffisants','quota-or-schema'],
      ['Source critique indisponible','critical-source-unavailable'],
      ['Lien sélectionné inaccessible','listening-link-unavailable'],
      ['Échec du build','build-failed'],
      ['Preuves ou quotas insuffisants','evidence-or-quota'],
      ['Hors du cycle dimanche 18 h – lundi','outside-release-window'],
      ['Deux observations complètes sont requises','observation-gate'],
      ['Deux semaines de brouillons planifiés réussis sont requises','weekly-gate']
    ]);
    const allowed = ['albums','mixes','nts','nova','youtube','fip','playlists','live'];
    const gaps = Object.fromEntries(allowed.filter(key=>Number.isSafeInteger(result.gaps?.[key]) && result.gaps[key]>=0).map(key=>[key,result.gaps[key]]));
    const status = ['blocked','observe','ready','noop','collected'].includes(result.status)?result.status:'other';
    emit({stage,status,reason:reasons.get(result.reason)??(status==='blocked'?'other-block':'none'),gaps});
    return result;
  } catch (error) {
    emit({stage,status:'exception'});
    throw error;
  }
}

async function runPrivateCycle({mode = 'observe', env = process.env, now = new Date(), fetcher = fetch, providerWait, approvedRelease} = {}, mark) {
  if (!['collect','observe','publish'].includes(mode)) throw new Error('Mode inconnu.');
  const config = {url:env.SUPABASE_URL ?? '',publicKey:env.SUPABASE_PUBLISHABLE_KEY ?? ''};
  if (!env.BONNES_ONDES_RUNNER_TOKEN) throw new Error('Accès privé non configuré.');
  mark('private-profile-read');
  const remote = await readRunnerProfile(config,env.BONNES_ONDES_RUNNER_TOKEN,fetcher);
  const profile = normalizeTasteProfile(remote.profile);
  const state = remote.state;
  state.providerBackoff ??= {};
  fetcher=publicProviderFetcher(fetcher,{now,backoff:state.providerBackoff,wait:providerWait});
  if (state?.version !== 1 || !Array.isArray(state.candidates) || !Array.isArray(state.dryRuns)) throw new Error('Index privé invalide.');
  const editions = readJson(publishedFile);
  const earlier = [legacyEdition,...editions];
  const startsOn = editionForCycle(now);
  const historyCatalog=[...legacyItems,...readRecommendationHistory(startsOn)];
  if(approvedRelease && (mode!=='publish' || approvedRelease.startsOn!==startsOn || !Array.isArray(approvedRelease.ids) || approvedRelease.ids.length!==9+playlistQuota(startsOn) || new Set(approvedRelease.ids).size!==approvedRelease.ids.length || ![startsOn,new Date(Date.parse(startsOn)-86400000).toISOString().slice(0,10)].includes(parisDate(now)))) throw new Error('Autorisation de publication invalide.');
  const already = editions.find(edition => edition.startsOn === startsOn);
  if (mode === 'publish' && already) return {status:'noop',reason:'Édition déjà enregistrée'};
  const sources = readJson(new URL('../editorial/sources.json',import.meta.url));
  const known = [...historyCatalog,...earlier.flatMap(editionItems)];
  const catalogueConfig=readJson(new URL('../editorial/album-catalogues.json',import.meta.url));
  const catalogueFingerprint=createHash('sha256').update(JSON.stringify(catalogueConfig)+await readFile(new URL('./bandcamp-albums.mjs',import.meta.url),'utf8')+await readFile(new URL('./album-catalogues.mjs',import.meta.url),'utf8')+await readFile(new URL('./label-news.mjs',import.meta.url),'utf8')).digest('hex');
  const snapshot=state.albumCatalogueSnapshot;
  const cached=snapshot?.fingerprint===catalogueFingerprint && snapshot?.startsOn===startsOn
    && Number.isFinite(Date.parse(snapshot.at)) && now.getTime()-Date.parse(snapshot.at)>=0
    && now.getTime()-Date.parse(snapshot.at)<(snapshot.status.some(row=>!['ok','empty'].includes(row.status))?3600000:6*3600000) && Array.isArray(snapshot.records) && Array.isArray(snapshot.status)
;
  mark('source-collection');
  const [collection,catalogues,endorsements,press,recentLives] = await Promise.all([
    discover({sources,profile,existing:known,now,fetcher}),
    cached ? Promise.resolve({records:snapshot.records,status:snapshot.status.map(row=>({...row,cachedAt:snapshot.at}))})
      : collectAlbumCatalogues({startsOn,today:parisDate(now),fetcher,catalogues:catalogueConfig}),
    collectEditorialEndorsements({fetcher}),
    collectMusicPress(readJson(new URL('../editorial/music-press.json',import.meta.url)),{fetcher,today:parisDate(now)}),
    collectRecentLives({sources,key:env.YOUTUBE_DATA_API_KEY,now,fetcher}),
  ]);
  const date = now.toISOString();
  if(!cached)state.albumCatalogueSnapshot={at:date,startsOn,fingerprint:catalogueFingerprint,
    records:catalogues.records.map(({evidenceHtml,...record})=>record),status:catalogues.status};
  // Older, personally relevant official performances compete with recent uploads.
  // They still need independent YouTube Data API verification on every observation.
  const archivalLives=readJson(new URL('../editorial/live-archive.json',import.meta.url))
    .filter(item=>item.date<=parisDate(now) && sources.some(source=>source.id===item.sourceId))
    .map(item=>({...item,collectedAt:date,verificationStatus:'source-verified'}));
  mark('youtube-mix-discovery');
  const youtubeMixes=await collectYouTubeMixes({startsOn,today:parisDate(now),profile,key:env.YOUTUBE_DATA_API_KEY,fetcher,recentOnly:mode==='collect',watchIds:state.youtubeMixWatchIds??[],watchChannelIds:state.youtubeMixWatchChannelIds??[],leadChannelIds:state.youtubeMixLeadChannelIds??[]});
  if(Array.isArray(youtubeMixes.watchIds))state.youtubeMixWatchIds=youtubeMixes.watchIds;
  if(Array.isArray(youtubeMixes.watchChannelIds))state.youtubeMixWatchChannelIds=youtubeMixes.watchChannelIds;
  if(Array.isArray(youtubeMixes.leadChannelIds))state.youtubeMixLeadChannelIds=youtubeMixes.leadChannelIds;
  state.youtubeMixDiagnostics={at:date,status:youtubeMixes.status,recentEligible:youtubeMixes.recentEligible??0,eligible:youtubeMixes.eligible??0,found:youtubeMixes.found??0,references:youtubeMixes.references??[],curatorCoverage:youtubeMixes.curatorCoverage??[],requestErrors:youtubeMixes.requestErrors??{}};
  const youtubeMixSummary={status:youtubeMixes.status,found:youtubeMixes.found??0,
    eligible:youtubeMixes.items.length,queries:youtubeMixes.queries??0,
    publicCandidates:youtubeMixes.items.slice(0,12).map(({title,source,date,url})=>({title,source,date,url}))};
  if(mode!=='collect') console.log('YouTube mix discovery',JSON.stringify(youtubeMixSummary));
  const newlyDiscoveredYouTubeMixes=youtubeMixes.items.map(item=>({...item,collectedAt:date}));
  const previous = rollCandidates(state.candidates,[...collection.candidates,...archivalLives,...recentLives.items,...newlyDiscoveredYouTubeMixes],now);
  const registered = readJson(new URL('../editorial/album-sources.json',import.meta.url));
  const linked = previous.filter(item => item.format === 'Album' && item.creator && item.editorialKind)
    .flatMap(item => [
      ...(item.primaryReleaseUrls ?? []).map(sourceUrl => ({
        title:item.title,creator:item.creator,label:new URL(sourceUrl).hostname,sourceUrl,
        editorialSource:item.editorialSource,editorialUrl:item.editorialUrl,
        editorialKind:item.editorialKind,editorialClaim:item.editorialClaim,editorialPublishedAt:item.editorialPublishedAt,
      })),
      ...(['curator-pick','critic-pick'].includes(item.editorialKind) ? (item.bandcampUrls ?? []).map(sourceUrl => ({
        title:item.title,creator:item.creator,label:item.editorialSource??'Bandcamp',sourceUrl,
        method:'bandcamp-album',editorialSource:item.editorialSource,editorialUrl:item.editorialUrl,
        editorialKind:item.editorialKind,editorialClaim:item.editorialClaim,
      })) : []),
    ]).slice(0,45);
  const priorAlbums=previous.filter(item=>item.format==='Album' && item.releaseProofUrl).map(item=>({
    title:item.title,creator:item.creator,label:item.source,sourceUrl:item.sourceUrl,url:item.url,listeningMappingUrl:item.listeningMappingUrl,
    method:item.sourceUrl.includes('.bandcamp.com/')?'bandcamp-album':undefined,
    editorialSource:item.editorialSource,editorialUrl:item.editorialUrl,
    editorialKind:item.editorialKind,editorialClaim:item.editorialClaim,
    editorialPublishedAt:item.editorialPublishedAt,tags:item.tags,
  }));
  const bySource=new Map();
  for(const record of [...priorAlbums,...registered,...catalogues.records,...linked,...press.records,...endorsements.records]) {
    bySource.set(record.sourceUrl,{...(bySource.get(record.sourceUrl)??{}),
      ...Object.fromEntries(Object.entries(record).filter(([,value])=>value!==undefined))});
  }
  const uniqueRecords=[...bySource.values()];
  // A media mention is only a lead until independent release and Spotify
  // identity have been verified against the primary source.
  for(const record of uniqueRecords) {
    const mention=matchMusicPress(record,press.mentions);
    const priority=x=>x?.editorialClaim==='Album of the Week'?3
      : x?.editorialClaim==='Best New Music'?3
      : x?.editorialClaim==='Album of the Day'?3
      : x?.editorialKind?1:0;
    if(mention && (priority(mention)>priority(record)||!record.editorialPublishedAt&&priority(mention)===priority(record))) Object.assign(record,mention);
  }
  const preferredSources=[...profile.favoritePublications,...profile.favoriteRadios,...profile.spotify.map(row=>row.name).filter(Boolean)].map(normalized);
  const preferredArtists=profile.favoriteArtists.map(normalized);
  const privateWeights=new Map((profile.weightedProfile?.artists??[]).map(row=>[normalized(row.artist),row.score]));
  const priority=record=>120*albumStyleFit(record.tags??[],profile.weightedProfile?.style_preferences??[])
    + .8*(privateWeights.get(normalized(record.creator))??0)
    +38*Number(preferredArtists.includes(normalized(record.creator)))
    +8*Number(preferredSources.includes(normalized(record.label)))
    +60*Number(preferredSources.includes(normalized(record.editorialSource)))
    +90*Number(record.editorialKind==='critic-pick')+70*Number(record.editorialKind==='curator-pick')
    +22*Number((record.tags??[]).some(tag=>profile.explore.map(normalized).includes(normalized(tag))));
  uniqueRecords.sort((a,b)=>priority(b)-priority(a)||a.sourceUrl.localeCompare(b.sourceUrl));
  for(const record of uniqueRecords) {
    const prior=previous.find(item=>item.releaseProofUrl && (item.sourceUrl===record.sourceUrl || (record.releaseDate && item.releaseDate===record.releaseDate))
      && normalized(item.creator)===normalized(record.creator) && normalized(item.title)===normalized(record.title));
    if(prior){record.tags ??= prior.tags; if(!record.url){record.url=prior.url;record.listeningProofUrl=prior.listeningProofUrl;record.listeningMappingUrl=prior.listeningMappingUrl;}}
  }
  // The edition is now curated-first: unendorsed label releases should not
  // consume Spotify/MusicBrainz verification budget or displace actual picks.
  const endorsedRecords=uniqueRecords.filter(record=>editorialEndorsement({...record,format:'Album'}));
  mark('album-verification');
  const evidence = filterConflictingDates(await verifyAlbums(endorsedRecords,fetcher));
  const albumVerificationCounts={leads:uniqueRecords.length,endorsed:endorsedRecords.length,originalDates:evidence.filter(row=>isoDateForAudit(row.verifiedReleaseDate)).length,verifiedListening:evidence.filter(row=>row.candidate).length,failures:evidence.filter(row=>!row.candidate).reduce((counts,row)=>{const reason=row.reason??'unknown';counts[reason]=(counts[reason]??0)+1;return counts;},{})};
  // Multiple verified primary sources can resolve to one Spotify album.
  // Never let a plain label catalogue overwrite the stronger editorial citation.
  const byListeningUrl=new Map();
  for(const row of evidence) {
    if(!row.candidate) continue;
    const candidate={...row.candidate,collectedAt:date,
      discoverySource:previous.find(item=>normalized(item.title)===normalized(row.candidate.title)
        && normalized(item.creator)===normalized(row.candidate.creator))?.provider};
    const url=canonicalUrl(candidate.url);
    const older=byListeningUrl.get(url);
    if(!older || (!older.editorialKind && candidate.editorialKind)
      || (older.editorialKind==='curator-pick' && candidate.editorialKind==='critic-pick')) byListeningUrl.set(url,candidate);
  }
  const albums=[...byListeningUrl.values()];
  const albumKeys = new Set(albums.map(item => canonicalUrl(item.url)));
  // Never carry a past verification into this run if its primary source is unavailable.
  const base = previous.filter(item => !albumKeys.has(canonicalUrl(item.url))).map(item=>
    item.format==='Album' && item.verificationStatus==='primary-verified' ? {...item,verificationStatus:'release-date-needed'} : item);
  const rolled = rollCandidates(base,[...collection.candidates,...recentLives.items,...newlyDiscoveredYouTubeMixes,...albums],now);
  mark('tracklist-enrichment');
  const {items:candidates,diagnostics:tracklists}=await enrichRadioTracklists(rolled,{fetcher,now});
  console.log('Tracklists des mixes',JSON.stringify(tracklists));
  const headers = {'x-bo-runner':env.BONNES_ONDES_RUNNER_TOKEN};
  const beforeKeys=new Set(state.candidates.map(item=>canonicalUrl(item.url)));
  const incremental={before:state.candidates.length,after:candidates.length,new:candidates.filter(item=>!beforeKeys.has(canonicalUrl(item.url))).length,
    catalogueCache:cached,recentLives:{count:recentLives.items.length,status:recentLives.status,sources:recentLives.sources},
    retained:candidates.filter(item=>beforeKeys.has(canonicalUrl(item.url))).length,tracklists:{...tracklists,youtubeAvailable:candidates.filter(item=>item.tracklist?.method==='youtube-description'&&item.tracklist.status==='available').length}};
  const profileSignalCounts=Object.fromEntries(['favoriteArtists','favoriteRadios','favoritePublications','spotify','explore','avoid'].map(key=>[key,profile[key].length]));
  profileSignalCounts.reactions=profile.signals.items.length;
  async function saveState() {
    // A consent revocation or profile edit during a long collection invalidates this observation.
    const latest=await readRunnerProfile(config,env.BONNES_ONDES_RUNNER_TOKEN,fetcher);
    if(latest.revision!==remote.revision)throw new Error('Profil modifié pendant la collecte.');
    await syncRpc(config,'bo_runner_state_save',{document:state},headers,fetcher);
    const saved=await readRunnerProfile(config,env.BONNES_ONDES_RUNNER_TOKEN,fetcher);
    if(saved.state.candidates.length!==state.candidates.length || saved.state.collections?.at(-1)?.at!==date)throw new Error('Index privé non confirmé.');
  }
  state.candidates = candidates;
  state.collections=[...(state.collections??[]),{at:date,profileRevision:remote.revision,...incremental}].slice(-90);
  state.history = [
    ...editions.map(edition=>({startsOn:edition.startsOn,number:edition.number,status:'published',
      ids:editionItems(edition).map(item=>item.id)})),
  ].slice(-104);
  state.dryRuns = state.dryRuns.filter(run => Date.parse(run.at) >= now.getTime()-14*86400000).slice(-30);
  // Public-source metadata may be warmed during daily collection independently
  // of whether the owner has imported a weighted profile.
  const publicSourceIds=new Set(sources.filter(source=>!source.onlyWhenFollowed).map(source=>source.id));
  const publicReleaseUrls=new Set([...registered,...catalogues.records,...press.records,...endorsements.records].map(row=>row.sourceUrl));
  const publicCorpus=items=>items.filter(item=>item.format==='Album'?publicReleaseUrls.has(item.releaseProofUrl)||publicReleaseUrls.has(item.sourceUrl):
    item.mixKind==='curated-mix'?item.publicCuratorUpload===true:publicSourceIds.has(item.sourceId)&&item.playlistOrigin!=='followed');
  const artistCache=new Map(Array.isArray(state.publicArtistCache)?state.publicArtistCache.slice(-900):[]);
  const artistBackoff=state.artistMetadataBackoff??={};
  const saveArtistCache=()=>{let bytes=0;const rows=[];for(const entry of [...artistCache].reverse()){const size=Buffer.byteLength(JSON.stringify(entry));if(bytes+size>750000||rows.length>=900)continue;rows.push(entry);bytes+=size;}state.publicArtistCache=rows.reverse();};
  if (mode === 'collect') {
    if(env.BONNES_ONDES_PUBLIC_METADATA==='true'){
      try{
        const {coverage}=await refreshPublicMetadata({options:{candidates,profile,earlier,catalog:historyCatalog,startsOn,now},
          publicCandidates:publicCorpus(candidates),cache:artistCache,backoff:artistBackoff,fetcher,limit:18,styleLimit:8});
        saveArtistCache();
        console.log('Enrichissement public',JSON.stringify(coverage));
      }catch{console.log('Enrichissement public temporairement indisponible');}
    }
    await saveState();
    return {status:'collected', candidates:candidates.length, albums:albums.length,incremental,profileRevision:remote.revision, catalogues:catalogues.status,press:press.status};
  }

  mark('live-verification');
  const lives = await verifyLives(candidates,sources,env.YOUTUBE_DATA_API_KEY,fetcher);
  const liveById = new Map(lives.items.map(item => [item.id,item]));
  // A preview comparison can exclude a previously shown mix without altering the
  // real candidate store or ordinary weekly recommendation rules.
  const previewExcludedIds=new Set(env.BONNES_ONDES_PREVIEW_DIR
    ? String(env.BONNES_ONDES_PREVIEW_EXCLUDE_YOUTUBE_IDS??'').split(',').filter(id=>/^[a-zA-Z0-9_-]{11}$/.test(id))
    : []);
  // Choose alternatives from working sources before ranking. Never waive a critical-source
  // check just because a stale candidate is cached. Independently reverified albums and
  // performances still require all downstream checks.
  const failedSources = new Set(collection.sources.filter(source=>source.status==='error').map(source=>source.sourceId));
  const rankedCandidates=candidates.filter(item=>!failedSources.has(item.sourceId)).filter(item=>!approvedRelease || approvedRelease.ids.includes(item.id)).filter(item=>!(item.mixKind==='curated-mix'
    && previewExcludedIds.has(item.embed?.id))).map(item=>liveById.get(item.id)??item);
  const weightedRelease=env.BONNES_ONDES_WEIGHTED_RELEASE==='true';
  const rankingOptions={optionalNova:weightedRelease,candidates:rankedCandidates,sources:collection.sources,profile,earlier,catalog:historyCatalog,startsOn,now,seen:Object.fromEntries(previous.map(item=>[canonicalUrl(item.url),item.firstSeenAt]))};
  mark('ranking');
  let report = weeklyShortlist(rankingOptions);
  if(weightedRelease&&(!profile.weightedProfile?.artists?.length||!profile.weightedProfile?.style_preferences?.length)){
    await saveState();return {status:'blocked',reason:'Profil pondéré indisponible'};
  }
  // Shadow comparison only: never replace the public report, its logs, its
  // artifacts, or the publication decision with the personal weighted ranking.
  // Limit provider requests to public configured sources and public release leads,
  // not followed-only sources or profile-driven YouTube searches.
  if(profile.weightedProfile && (weightedRelease || (mode==='observe' && env.BONNES_ONDES_WEIGHTED_OBSERVE==='true'))){
    const publicCandidates=publicCorpus(rankedCandidates);
    try {
      const comparison=await compareWeeklyWeighted({options:rankingOptions,weightedProfile:profile.weightedProfile,publicCandidates,cache:artistCache,backoff:artistBackoff,fetcher,limit:12});
      saveArtistCache();
      if(weightedRelease)report=comparison.after;
      state.weightedObservation={at:date,startsOn,profileRevision:remote.revision,coverage:comparison.coverage,
        before:Object.fromEntries(Object.entries(comparison.before.selected).map(([k,rows])=>[k,rows.map(row=>({id:row.item.id,title:row.item.title}))])),
        after:Object.fromEntries(Object.entries(comparison.after.selected).map(([k,rows])=>[k,rows.map(row=>({id:row.item.id,title:row.item.title,score:row.score,editorialWork:row.editorialWork,weightedAffinity:row.weightedAffinity,creator:row.item.creator,url:row.item.url,tags:row.item.tags}))])),
        playlistAudit:comparison.after.rankings.filter(row=>row.item.format==='Playlist').map(row=>({id:row.item.id,title:row.item.title,creator:row.item.creator,url:row.item.url,score:row.score,playlistWork:row.playlistWork,weightedAffinity:row.weightedAffinity,verifiedTrackCount:row.item.playlistTracklist?.tracks?.length??0})).slice(0,60),
        albumAudit:comparison.after.rankings.filter(row=>row.item.format==='Album').map(row=>({id:row.item.id,title:row.item.title,score:row.score,editorialWork:row.editorialWork,weightedAffinity:row.weightedAffinity})).slice(0,40),
        albumRejected:comparison.after.rejected.filter(row=>row.format==='Album').map(({id,title,reason})=>({id,title,reason})).slice(0,50),
        albumVerificationCounts,
        albumRejectionCounts:comparison.after.rejected.filter(row=>row.format==='Album').reduce((counts,row)=>{counts[row.reason]=(counts[row.reason]??0)+1;return counts;},{}),
        recentLives:{count:recentLives.items.length,status:recentLives.status,sources:recentLives.sources},
        liveAudit:comparison.after.rankings.filter(row=>row.item.format==='Live session').slice(0,40).map(row=>({id:row.item.id,title:row.item.title,date:row.item.date,score:row.score,editorialWork:row.editorialWork,weightedAffinity:row.weightedAffinity})),
        mixAudit:comparison.after.rankings.filter(row=>row.item.format==='Radio show').slice(0,60).map(row=>({id:row.item.id,title:row.item.title,creator:row.item.creator,score:row.score,curatorPriority:row.curatorPriority,editorialWork:row.editorialWork,weightedAffinity:row.weightedAffinity})),
        // Private state only: retain the reason for every candidate, including
        // those removed before ranking, with no public logs or artifacts.
        curatorAudit:candidates.filter(item=>['Radio show','Playlist'].includes(item.format)).map(item=>{
          const eligible=comparison.after.rankings.find(row=>row.item.id===item.id);
          const rejected=comparison.after.rejected.find(row=>row.id===item.id);
          const selected=Object.values(comparison.after.selected).flat().some(row=>row.item.id===item.id);
          return {id:item.id,title:item.title,creator:item.creator,sourceId:item.sourceId,format:item.format,
            eligible:!!eligible,selected,score:eligible?.score,curatorPriority:eligible?.curatorPriority??eligible?.playlistWork?.curatorPriority,
            ...(item.format==='Radio show'&&{mixUniverse:eligible?.mixUniverse,mixGenreProfile:eligible?.mixGenreProfile,mixDiversityAdjustment:eligible?.mixDiversityAdjustment,mixAdjustedScore:eligible?.mixAdjustedScore,editorialWork:eligible?.editorialWork,
              tracklistStatus:item.tracklist?.status??'unknown',trackCount:item.tracklist?.tracks?.length??0,
              verifiedTracklist:eligible?.tracklistAffinity?.available===true}),
            reason:rejected?.reason??(eligible?(selected?'selected':'not-selected'):failedSources.has(item.sourceId)?'source-unavailable':'filtered-before-ranking')};
        }),
        complete:comparison.after.complete,gaps:comparison.after.gaps};
    } catch { state.weightedObservation={at:date,profileRevision:remote.revision,status:'unavailable'}; if(weightedRelease){await saveState();return {status:'blocked',reason:'Classement pondéré indisponible'};} }
  } else if(!profile.weightedProfile || state.weightedObservation?.profileRevision!==remote.revision){
    delete state.weightedObservation;
  }
  mark('ranking-comparison');
  const neutral=weeklyShortlist({candidates:rankedCandidates,sources:collection.sources,
    profile:emptyTasteProfile(),earlier,catalog:historyCatalog,startsOn,now,
    seen:Object.fromEntries(previous.map(item=>[canonicalUrl(item.url),item.firstSeenAt]))});
  const withoutTracklists=weeklyShortlist({candidates:rankedCandidates,sources:collection.sources,
    profile,earlier,catalog:historyCatalog,startsOn,now,tracklistWeight:0,
    seen:Object.fromEntries(previous.map(item=>[canonicalUrl(item.url),item.firstSeenAt]))});
  const tracklistComparison={
    rankedMixes:report.rankings.filter(x=>x.item.format==='Radio show').length,
    available:report.rankings.filter(x=>x.tracklistAffinity.available).length,
    boosted:report.rankings.filter(x=>x.tracklistAffinity.points>0).length,
    lowered:report.rankings.filter(x=>x.tracklistAffinity.points<0).length,
    groups:Object.fromEntries((report.selected.mixes?['mixes']:['nts','nova','youtube','fip']).map(section=>[section,{
      before:withoutTracklists.selected[section].map(row=>row.item.title),
      after:report.selected[section].map(row=>row.item.title),
      changed:withoutTracklists.selected[section].map(row=>row.item.id).join('|')!==report.selected[section].map(row=>row.item.id).join('|')
    }]))
  };
  console.log('Comparaison tracklists',JSON.stringify(tracklistComparison));
  const comparison=Object.fromEntries(Object.entries(report.selected).map(([section,rows])=>[section,{
    personalized:rows.map(row=>row.item.title),neutral:neutral.selected[section].map(row=>row.item.title),
    changed:rows.map(row=>row.item.id).join('|')!==neutral.selected[section].map(row=>row.item.id).join('|'),
  }]));
  async function writeReport(build='not-run') {
    const result=observationReport(report,{profileRevision:remote.revision,profileUpdatedAt:remote.profileUpdatedAt,
      profileSignalCounts,comparison,tracklistComparison,incremental,albumEvidence:evidence,catalogues:[...catalogues.status,...endorsements.status,...press.status],sources:collection.sources,liveStatus:lives.status,
      youtubeMixes:youtubeMixSummary,build});
    if(env.BONNES_ONDES_OBSERVATION_DIR && !weightedRelease) {
      await mkdir(env.BONNES_ONDES_OBSERVATION_DIR,{recursive:true});
      await writeFile(join(env.BONNES_ONDES_OBSERVATION_DIR,'recommendations.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
      await writeFile(join(env.BONNES_ONDES_OBSERVATION_DIR,'recommendations.md'),renderObservation(result),{mode:0o600});
    }
    return result;
  }
  mark('report-validation');
  await writeReport();
  const fingerprint = createHash('sha256').update(JSON.stringify({
    sources,albumCatalogues:readJson(new URL('../editorial/album-catalogues.json',import.meta.url)),
    archivalLives:readJson(new URL('../editorial/live-archive.json',import.meta.url)),albums:registered,profileRevision:remote.revision,
    youtubeMixSearches:await readFile(new URL('./youtube-mixes.mjs',import.meta.url),'utf8'),
    tracklistAffinity:await readFile(new URL('./tracklist-affinity.mjs',import.meta.url),'utf8'),
    mixTracklists:await readFile(new URL('./mix-tracklists.mjs',import.meta.url),'utf8'),
    ranking:await readFile(new URL('./weekly-ranking.mjs',import.meta.url),'utf8'),
    evidence:await readFile(new URL('./weekly-evidence.mjs',import.meta.url),'utf8'),
    editorial:await readFile(new URL('./editorial-endorsements.mjs',import.meta.url),'utf8'),
    recommendationPolicy:await readFile(new URL('./recommendation-policy.mjs',import.meta.url),'utf8'),
    catalogues:await readFile(new URL('./album-catalogues.mjs',import.meta.url),'utf8'),
    cycle:await readFile(new URL('./private-cycle.mjs',import.meta.url),'utf8'),
    links:await readFile(new URL('./album-links.mjs',import.meta.url),'utf8'),
    bandcamp:await readFile(new URL('./bandcamp-albums.mjs',import.meta.url),'utf8'),
    news:await readFile(new URL('./label-news.mjs',import.meta.url),'utf8'),
    providerPolicy:await readFile(new URL('./provider-policy.mjs',import.meta.url),'utf8'),
    releaseMetadata:await readFile(new URL('./release-metadata.mjs',import.meta.url),'utf8'),
    discovery:await readFile(new URL('./discovery.mjs',import.meta.url),'utf8'),
    policy:await readFile(new URL('./automation-policy.mjs',import.meta.url),'utf8'),
  })).digest('hex');
  const status = {status:'blocked',incremental,gaps:report.gaps,albums:albums.length,live:lives.items.length,
    albumRejections:evidence.filter(row=>!row.candidate).map(row=>({sourceUrl:row.sourceUrl,reason:row.reason})),
    catalogues:catalogues.status, liveStatus:lives.status, profileRevision:remote.revision};
  if (!report.complete) {
    await saveState();
    return {...status,reason:'Quotas insuffisants'};
  }
  // A critical provider error blocks publication even if older cached candidates fill its quota.
  if (collection.sources.some(source => source.status === 'error' && Object.values(report.selected).flat()
    .some(entry => entry.item.sourceId === source.sourceId))) {
    await saveState();
    return {...status,reason:'Source critique indisponible'};
  }
  mark('public-edition-validation');
  const draft = publicEdition(report,earlier,historyCatalog);
  mark('editorial-enrichment');
  await enrichAlbumReviews(draft.albums,{fetcher});
  enrichAlbumSoundsLike(draft.albums.map(item=>Object.assign(item,{tags:report.draft.albums.find(x=>x.id===item.id)?.tags??[]})),artistCache,now);
  for(const item of draft.albums)delete item.tags;
  if(approvedRelease){
    const actual=editionItems(draft).map(item=>item.id);
    if(actual.length!==approvedRelease.ids.length||approvedRelease.ids.some(id=>!actual.includes(id)))throw new Error('Sélection validée non reproduite.');
    draft.publishedAt=parisDate(now);
  }
  mark('link-validation');
  for (const item of editionItems(draft)) {
    // Spotify embeds and YouTube videos have already passed their provider APIs;
    // NTS show pages and Nova episodes come from independently verified official
    // provider feeds. A crawler-blocked HTML fetch is not a dead player link.
    const host = new URL(item.url).hostname.toLowerCase();
    const alreadyVerified = item.embed?.provider === 'spotify'
      || item.embed?.provider === 'youtube'
      || ['www.nts.live','nts.live','podcasts.nova.fr','www.radiofrance.fr'].includes(host);
    if (alreadyVerified) continue;
    try { await readPublicPage(item.url,fetcher); }
    catch {
      await saveState();
      return {...status,reason:'Lien sélectionné inaccessible'};
    }
  }

  mark('build-staging');
  const staging = await mkdtemp(join(tmpdir(),'bonnes-ondes-release-'));
  try {
    for (const path of ['app','editorial','public','next.config.ts','package.json','tsconfig.json','postcss.config.mjs','node_modules','private-sync']) {
      cpSync(join(root,path),join(staging,path),{recursive:true,verbatimSymlinks:true,mode:constants.COPYFILE_FICLONE});
    }
    await writeFile(join(staging,'editorial/editions.json'),JSON.stringify([...editions,draft],null,2)+'\n');
    // An explicitly requested preview is isolated from the published editorial JSON.
    if (env.BONNES_ONDES_PREVIEW_DIR) {
      if (mode !== 'observe') throw new Error('La prévisualisation ne doit jamais publier.');
      const journalFile = join(staging,'app/journal.tsx');
      let journal = await readFile(journalFile,'utf8');
      const currentSelection = 'const updateEdition = () => setIssue(selectEdition(issues) ?? issues[0]);';
      const previewSelection = 'const updateEdition = () => setIssue(issues.at(-1) ?? issues[0]);';
      const libraryKey = "const storageKey = 'off-frequency.library.v1';";
      if (!journal.includes(currentSelection) || !journal.includes(libraryKey)) throw new Error('Interface de prévisualisation à revoir.');
      journal = journal.replace(currentSelection, previewSelection).replace(libraryKey,
        "const storageKey = 'off-frequency.library.preview-2026-11-23.v1';");
      await writeFile(journalFile,journal);

      // The preview must not modify the visitor's real profile or remote Supabase data.
      const syncFile = join(staging,'app/profile-sync.tsx');
      const sync = await readFile(syncFile,'utf8');
      const syncConfig = "const config = {url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', publicKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''};";
      if (!sync.includes(syncConfig)) throw new Error('Synchronisation de prévisualisation à revoir.');
      await writeFile(syncFile,sync.replace(syncConfig,"const config = {url: '', publicKey: ''};"));
      const tasteFile = join(staging,'editorial/taste-profile.mjs');
      const taste = await readFile(tasteFile,'utf8');
      const tasteKey = "export const tasteProfileKey = 'off-frequency.taste-profile.v1';";
      if (!taste.includes(tasteKey)) throw new Error('Profil de prévisualisation à revoir.');
      await writeFile(tasteFile,taste.replace(tasteKey,
        "export const tasteProfileKey = 'off-frequency.taste-profile.preview-2026-11-23.v1';"));
      const route = join(staging,'app/previsualisation/2026-11-23');
      await mkdir(route,{recursive:true});
      await writeFile(join(route,'page.tsx'),`import Journal from '../../journal';
export default function PreviewEdition() {
  return <>
    <div style={{padding:'12px 18px',background:'#f5e8cf',color:'#242424',textAlign:'center',fontSize:14,fontWeight:600}}>
      Prévisualisation de l’édition du 23 novembre 2026. La sélection publique actuelle reste inchangée.
    </div>
    <Journal />
  </>;
}
`);
    }
    // Preserve the reviewed Next configuration, including public Supabase auth configuration.
    mark('build');
    const build = spawnSync(process.execPath,['node_modules/next/dist/bin/next','build'], {
      cwd:staging,env:{...env,NEXT_PUBLIC_BASE_PATH:'/bonnesondes'},encoding:'utf8',
    });
    if (build.status !== 0) {
      await saveState();
      return {...status,reason:'Échec du build'};
    }
    mark('build-output-validation');
    const html = await readFile(join(staging,'out/index.html'),'utf8');
    if (!html.includes('/bonnesondes/_next/')) throw new Error('Chemins statiques invalides.');
    await writeReport('passed');
    mark('publication-gate');
    const decision = publicationDecision({at:now,startsOn,editions,complete:true,
      enabled:mode === 'publish' ? env.AUTO_PUBLISH_ENABLED : 'false',observations:state.dryRuns,fingerprint,
      weightedLaunchApproved:weightedRelease&&env.BONNES_ONDES_WEIGHTED_LAUNCH_APPROVED==='true',earlyReleaseApproved:Boolean(approvedRelease)});
    if (mode === 'observe') {
      if (env.BONNES_ONDES_PREVIEW_DIR) {
        await readFile(join(staging,'out/previsualisation/2026-11-23/index.html'),'utf8');
        await mkdir(env.BONNES_ONDES_PREVIEW_DIR,{recursive:true});
        cpSync(join(staging,'out'),env.BONNES_ONDES_PREVIEW_DIR,{recursive:true});
      }
      state.dryRuns.push({id:env.GITHUB_RUN_ID ?? date,at:date,complete:true,fingerprint,
        trigger:env.GITHUB_EVENT_NAME === 'schedule' ? 'schedule' : 'manual'});
      await saveState();
      return {status:'observe',complete:true,startsOn,profileRevision:remote.revision,incremental};
    }
    await saveState();
    if (decision.status !== 'publish') return decision;
    if (!env.BONNES_ONDES_RELEASE_DIR) throw new Error('Dossier de release absent.');
    cpSync(join(staging,'out'),env.BONNES_ONDES_RELEASE_DIR,{recursive:true});
    await writeFile(join(env.BONNES_ONDES_RELEASE_DIR,'editions.json'),JSON.stringify([...editions,draft],null,2)+'\n',{mode:0o600});
    return {status:'ready',startsOn};
  } finally {
    await rm(staging,{recursive:true,force:true});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const result = await privateCycle({mode:process.argv[2] ?? 'observe'});
    // Only aggregate evidence and non-personal failure categories enter Actions logs.
    console.log(JSON.stringify(result));
    if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT,'status='+result.status+'\n',{flag:'a'});
    if (result.status === 'blocked') process.exitCode=1;
  } catch {
    console.error('Cycle interrompu. Configuration privée, fournisseur ou build indisponible.');
    process.exitCode=1;
  }
}
