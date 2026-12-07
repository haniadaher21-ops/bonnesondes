import { canonicalUrl, isoDate, sourceUrl } from '../editorial/edition.mjs';
import {bandcampAlbum} from './bandcamp-albums.mjs';
import {primaryEditionKind,labelCompanionRelease} from './release-types.mjs';
import {listeningResolver} from './album-links.mjs';
import { text } from './discovery-feeds.mjs';
import { livePerformer } from './recommendation-policy.mjs';
import {officialLiveGenres} from './live-style-evidence.mjs';
import {liveMusicalDetails} from './live-musical-details.mjs';

import { readPublicPage, albumListeningLink } from './album-catalogues.mjs';

import { normalized, primaryReleaseDate } from './release-metadata.mjs';
export { normalized, primaryReleaseDate } from './release-metadata.mjs';

// Allowed hosts publish releases directly. Editorial and retail sites are not release evidence.
const primaryPaths = new Map([
  ['rhymesayers.com', /^\/(?:products|blogs\/news)\//],
  ['www.subpop.com', /^\/releases\//],
  ['ninjatune.net', /^\/release\//],
  ['www.ninjatune.net', /^\/release\//],
  ['downloads.ninjatune.net', /^\/release\//],
  ['ghostly.com', /^\/releases\//],
]);

export function linkedReleaseSources(html) {
  return [...new Set([...html.matchAll(/href\s*=\s*["'](https:\/\/[^"'\s<>]+)["']/gi)].flatMap(match => {
    const url = sourceUrl(match[1]);
    if (!url || url.port || !primaryPaths.get(url.hostname)?.test(url.pathname)) return [];
    return [url.origin + url.pathname];
  }))].slice(0, 2);
}

export async function verifyAlbums(records, fetcher = fetch) {
  const results = [];
  const resolveListening=listeningResolver(fetcher);
  for (const record of records) {
    const primary = sourceUrl(record.sourceUrl);
    let candidate;
    let verifiedReleaseDate;
    let failure = 'Source primaire inaccessible';
    try {
      if (!primary || !text(record.title) || !text(record.creator)) throw new Error();
      const html = record.evidenceHtml ?? await readPublicPage(primary.href, fetcher);
      failure = 'Date originale ou identité non confirmée';
      const companion=record.method==='label-companion'?labelCompanionRelease(html,record):undefined;
      if(record.method==='label-companion'&&!companion)throw new Error();
      const structuredDate = companion?.releaseDate??primaryReleaseDate(html, record);
      if (record.releaseDate && structuredDate && record.releaseDate !== structuredDate) throw new Error();
      const releaseDate = record.releaseDate ?? structuredDate;
      const primaryAlbum=record.method==='bandcamp-album'?bandcampAlbum(html,primary.href,record.label):undefined;
      if(record.method==='bandcamp-album' && (!structuredDate || !primaryAlbum))throw new Error();
      const releaseKind=companion?.releaseKind??primaryAlbum?.releaseKind??primaryEditionKind(html,record);
      if(!releaseKind){failure='Réédition sans nouveaux titres vérifiés';throw new Error();}
      if(releaseKind==='expanded'&&!structuredDate){failure='Date de l’édition enrichie non vérifiée';throw new Error();}
      if (!releaseDate) throw new Error();
      verifiedReleaseDate = releaseDate;
      failure = 'Lien Spotify de cet album non confirmé';
      const links = new Set([...html.matchAll(/href\s*=\s*["'](https:\/\/open\.spotify\.com\/album\/[a-zA-Z0-9]{22})(?=[?/#"'])/gi)].map(match => match[1]));
      const listening=record.url ? {url:record.url,proof:record.listeningProofUrl??primary.href} : await resolveListening({...record,evidenceHtml:html});
      failure=listening.reason ?? failure;
      const spotify = sourceUrl(listening.url ?? albumListeningLink(html) ?? (links.size === 1 ? [...links][0] : undefined));
      const albumId = spotify?.origin === 'https://open.spotify.com' && spotify.pathname.match(/^\/album\/([a-zA-Z0-9]{22})$/)?.[1];
      if (!albumId) throw new Error();
      const oembedUrl='https://open.spotify.com/oembed?url=' + encodeURIComponent(spotify.href);
      const embed = await fetcher(oembedUrl,
        { signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!embed.ok) throw new Error();
      const metadata = await embed.json();
      if (normalized(metadata.title) !== normalized(record.title)
        || metadata.provider_name && metadata.provider_name !== 'Spotify'
        || canonicalUrl(metadata.iframe_url) !== 'https://open.spotify.com/embed/album/' + albumId) throw new Error();
      const cover = sourceUrl(metadata.thumbnail_url);
      const trustedCover = cover && (cover.hostname === 'i.scdn.co' || cover.hostname.endsWith('.scdn.co')
        || cover.hostname === 'spotifycdn.com' || cover.hostname.endsWith('.spotifycdn.com'));
      // Spotify oEmbed provides the cover for the exact verified album ID.
      candidate = {
        id: 'spotify-' + albumId, title: record.title, creator: record.creator, source: record.label,
        ...(trustedCover && {artwork:cover.href}),
        provider: record.label, format: 'Album', url: spotify.href, sourceUrl: primary.href,
        releaseDate, releaseProofUrl: record.dateProofUrl ?? primary.href, date: releaseDate, dateKind: releaseKind==='expanded'?'expanded-release':'release', releaseKind,
        ...(releaseKind==='expanded'&&{newMusicProofUrl:companion?.newMusicProofUrl??primary.href}), verificationStatus: 'primary-verified',
        embed: { provider: 'spotify', id: albumId }, listeningProofUrl:oembedUrl,listeningMappingUrl:record.url?record.listeningMappingUrl:listening.proof, tags:[...new Set([...(record.tags??[]),...(primaryAlbum?.tags??[])])],
        editorialSource:record.editorialSource,editorialUrl:record.editorialUrl,editorialKind:record.editorialKind,editorialClaim:record.editorialClaim,
        editorialPublishedAt:record.editorialPublishedAt,
      };
    } catch { /* A blocked or ambiguous source cannot confirm an original release. */ }
    results.push({ title: record.title, creator:record.creator, sourceUrl: record.sourceUrl, candidate, verifiedReleaseDate, ...(!candidate && {reason: failure}) });
  }
  return results;
}

// Use only explicit genre tags supplied by the verified channel. Do not guess
// that a video is soul, jazz or rap based on its channel or an artist's name.
const musicStyles = ['jazz','soul','neo soul','funk','disco','house','techno','electronic','electronica',
  'ambient','indie rock','psychedelic rock','rock','punk','post punk','hip hop','rap','r b',
  'reggae','dub','afrobeat','afrobeats','folk','country','pop','experimental','dance',
  'alternative r&b','contemporary r&b','indie pop','dream pop','art pop','alternative pop','synthpop','synth pop','hyperpop','dance pop','indie folk','folk rock','garage rock','cloud rap','grime','alternative hip hop','latin pop','reggaeton','bossa nova','afro house','downtempo','drum and bass'];
function musicTags(snippet) {
  const published = Array.isArray(snippet?.tags) ? snippet.tags.slice(0,50) : [];
  const tagged = published.filter(value=>typeof value==='string').map(normalized);
  return musicStyles.filter(style => {
    const n=normalized(style);
    return tagged.some(value => (' '+value+' ').includes(' '+n+' '));
  });
}

function seconds(duration) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration ?? '');
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0;
}

export async function verifyLives(candidates, sources, key, fetcher = fetch) {
  if (!key) return { items: [], status: 'Clé YouTube Data API absente. Durée des sessions non confirmée.' };
  const channels = new Map(sources.filter(source => source.method === 'youtube-atom').map(source => [source.id, source.channelId]));
  const byId = new Map(candidates.filter(item => item.format === 'Live session' && item.officialVideo
    && item.embed?.provider === 'youtube' && /^[\w-]{11}$/.test(item.embed.id) && channels.has(item.sourceId)
    && canonicalUrl(item.url) === 'https://www.youtube.com/watch?v=' + item.embed.id).map(item => [item.embed.id, item]));
  const items = [];
  const ids = [...byId.keys()];
  let failure = 'Métadonnées YouTube invalides';
  try {
    for (let offset = 0; offset < ids.length; offset += 50) {
      const query = new URLSearchParams({ part: 'contentDetails,status,snippet', id: ids.slice(offset, offset + 50).join(',') });
      const response = await fetcher('https://www.googleapis.com/youtube/v3/videos?' + query,
        { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!response.ok) { failure = 'YouTube Data API HTTP ' + response.status; throw new Error(); }
      for (const video of (await response.json()).items) {
        const item = byId.get(video.id);
        const duration = seconds(video.contentDetails?.duration);
        const title = video.snippet?.title ?? '';
        if (!item || video.snippet?.channelId !== channels.get(item.sourceId) || video.status?.embeddable !== true
          || video.status.privacyStatus !== 'public' || video.snippet.liveBroadcastContent !== 'none' || duration <= 180
          || /\b(interview|shorts?|teaser|trailer|extrait|clip|official music video|behind the scenes)\b/i.test(title)) continue;
        if (item.creator && !normalized(title).includes(normalized(item.creator))) continue;
        const date=video.snippet?.publishedAt?.slice(0,10);
        const creator=livePerformer(title,item.creator);
        const videoTags=musicTags(video.snippet);
        const descriptionTags=officialLiveGenres(video.snippet?.description,creator);
        items.push({ ...item, title, creator,
          videoSourceUrl:item.url,officialVideo:true,
          tags: [...new Set([...(item.tags ?? []), ...videoTags,...descriptionTags])],
          styleEvidence:{videoTags,descriptionTags,sourceUrl:item.url},
          liveDetails:{...liveMusicalDetails(video.snippet?.description,creator,title,[...videoTags,...descriptionTags]),sourceUrl:item.url},
          ...(isoDate(date) && {date,dateKind:'published'}),
          minutes: duration / 60, verificationStatus: 'performance-verified' });
      }
    }
  } catch {
    return { items, status: failure + '. Les vidéos sans preuve restent à vérifier.' };
  }
  return { items, status: items.length + ' vidéo(s) publique(s) intégrable(s), de plus de trois minutes, sur une chaîne officielle.' };
}
