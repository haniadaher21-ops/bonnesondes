'use client';

import { useEffect, useState } from 'react';
import { Disc3, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RadioMetadata } from './content';
import { parseNovaNowPlaying, fetchNovaSnapshot, NOVA_REFRESH_MS } from './nova-nowplaying.mjs';
import { parseMeuhNowPlaying } from './meuh-nowplaying.mjs';
import { radioArtworkUrl } from './radio-artwork.mjs';
import { findNovaCatalogueArtwork } from './nova-catalogue-artwork.mjs';
import { parseCampusParisReader, parseRadioCultShow, parseWorldwideSchedule, parseSpinitronReader, parseKcrwNowPlaying, parseWxycReader } from './campus-nowplaying.mjs';
import { parseCampusSnapshot } from './campus-relay.mjs';
import { spotifyRadioSearchUrl } from './spotify-radio-link.mjs';

type BroadcastStep = {
  embedType: string;
  start: number;
  end: number;
  title?: string;
  highlightedArtists?: string[];
  performers?: string;
  authors?: string;
  visual?: string;
};

export type OnAir = { title: string; artist?: string; playedAt?: string; artwork?: string; kind?: string };

async function readOnAir(response: Response, metadata: RadioMetadata): Promise<OnAir | null> {
  if (!response.ok) throw new Error('Métadonnées indisponibles');

  if (metadata.provider === 'campus-json') {
    return parseCampusSnapshot(await response.json(),metadata.station);
  }
  if (metadata.provider === 'kcrw-json') {
    return parseKcrwNowPlaying(await response.json());
  }
  if (metadata.provider === 'wxyc-reader') {
    return parseWxycReader(await response.text());
  }
  if (metadata.provider === 'spinitron-reader') {
    return parseSpinitronReader(await response.text(),metadata.timezone);
  }
  if (metadata.provider === 'campus-paris-reader') {
    return parseCampusParisReader(await response.text());
  }
  if (metadata.provider === 'radiocult-live') {
    return parseRadioCultShow(await response.json());
  }
  if (metadata.provider === 'nova-json') {
    return parseNovaNowPlaying(await response.json(),metadata.station);
  }

  if (metadata.provider === 'azuracast') {
    const data: { now_playing?: { song?: OnAir & { art?: string } } } = await response.json();
    const song = data.now_playing?.song;
    return song?.title ? { title: song.title, artist: song.artist, artwork: radioArtworkUrl(song.art) } : null;
  }

  if (metadata.provider === 'nts') {
    const data: { results?: { channel_name: string; now?: { broadcast_title?: string } }[] } = await response.json();
    const title = data.results?.find(channel => channel.channel_name === metadata.channel)?.now?.broadcast_title;
    return title ? { title } : null;
  }

  const data: { steps?: Record<string, BroadcastStep> } = await response.json();
  const now = Date.now() / 1000;
  const current = Object.values(data.steps ?? {})
    .filter(step => step.embedType === 'song' && step.start <= now && now < step.end)
    .sort((a, b) => b.start - a.start)[0];
  if (!current?.title) return null;
  const artist = current.highlightedArtists?.filter(Boolean).join(', ') || current.performers || current.authors;
  return { title: current.title, artist, artwork: radioArtworkUrl(current.visual) };
}

function BroadcastArtwork({ artwork, title, isNts, onFailure }: {
  artwork: string; title: string; isNts: boolean; onFailure?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img className="station-cover" src={artwork} alt={isNts ? 'Visuel de l’émission ' + title : 'Pochette du morceau ' + title}
    width={88} height={88} loading="lazy" referrerPolicy="no-referrer" onError={() => { setFailed(true); onFailure?.(); }} />;
}

const campusReaderCache = new Map<string, { at: number; promise: Promise<string> }>();
function readCampusPlaylist(endpoint: string, headers: Record<string,string> | undefined) {
  const cached = campusReaderCache.get(endpoint);
  if (cached && Date.now() - cached.at < 25_000) return cached.promise;
  const promise = fetch(endpoint, { cache: 'no-store', headers, signal: AbortSignal.timeout(12000) })
    .then(response => { if (!response.ok) throw new Error('Playlist indisponible'); return response.text(); })
    .catch(error => { if (campusReaderCache.get(endpoint)?.promise === promise) campusReaderCache.delete(endpoint); throw error; });
  campusReaderCache.set(endpoint, { at: Date.now(), promise });
  return promise;
}

export default function RadioTrack({ metadata, saveTrack, compact = false, inline = false, active = false }: {
  metadata?: RadioMetadata; saveTrack: (track: OnAir) => ReactNode; compact?: boolean; inline?: boolean; active?: boolean;
}) {
  const [track, setTrack] = useState<OnAir | null>(null);
  const [loading, setLoading] = useState(true);
  const [failedArtwork, setFailedArtwork] = useState<{ key: string; urls: string[] }>({key:'',urls:[]});
  const [catalogueArtwork, setCatalogueArtwork] = useState<{
    key: string; result: { artwork: string; storeUrl: string } | null;
  } | null>(null);

  useEffect(() => {
    if (!metadata) {
      setLoading(false);
      return;
    }
    const activeMetadata = metadata;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let inFlight = false;
    const nextDelay = () => {
      if (['spinitron-reader','wxyc-reader','kcrw-json','campus-json'].includes(activeMetadata.provider)) return 60_000;
      if (activeMetadata.provider === 'campus-paris-reader') return 120_000;
      if (activeMetadata.provider === 'radiocult-live') return 60_000;
      if (activeMetadata.provider === 'meuh-json') return active && !document.hidden ? 15_000 : 60_000;
      if (activeMetadata.provider === 'nova-json') return document.hidden ? 30_000 : active ? NOVA_REFRESH_MS : 15_000;
      if (document.hidden) return 30_000;
      if (active && ['radio-france','azuracast'].includes(activeMetadata.provider)) return 5_000;
      return compact ? 30_000 : 15_000;
    };

    async function refresh() {
      if (controller.signal.aborted || inFlight) return;
      inFlight = true;
      clearTimeout(timer);
      try {
        const headers: Record<string,string> | undefined = ['spinitron-reader','wxyc-reader'].includes(activeMetadata.provider) ? {
          'X-Cache-Tolerance':'0','X-Respond-With':'markdown',
        } : undefined;
        let onAir: OnAir | null = null;
        if (activeMetadata.provider === 'meuh-json') {
          const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
          const snapshot=await fetchNovaSnapshot(activeMetadata.endpoint,key,fetch,12000);
          onAir=parseMeuhNowPlaying(snapshot);
        } else if (activeMetadata.provider === 'campus-json') {
          const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
          const snapshot=await fetchNovaSnapshot(activeMetadata.endpoint,key,fetch,15000);
          onAir=parseCampusSnapshot(snapshot,activeMetadata.station);
        } else if (activeMetadata.provider === 'nova-json') {
          const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
          const snapshot=await fetchNovaSnapshot(activeMetadata.endpoint,key);
          onAir=parseNovaNowPlaying(snapshot,activeMetadata.station);
        } else if (activeMetadata.provider === 'spinitron-reader') {
          onAir = parseSpinitronReader(await readCampusPlaylist(activeMetadata.endpoint, headers), activeMetadata.timezone);
        } else if (activeMetadata.provider === 'radiocult-live') {
          try {
            const response = await fetch(activeMetadata.endpoint, { signal: controller.signal, cache: 'no-store' });
            onAir = await readOnAir(response, activeMetadata);
          } catch { /* The public schedule is the fallback when the live API is unavailable. */ }
          if (!onAir && !controller.signal.aborted) {
            const response = await fetch('https://r.jina.ai/https://www.worldwidefm.net/schedule', {
              signal: controller.signal, cache: 'no-store',
              headers: { 'X-Cache-Tolerance': '60', 'X-Respond-With': 'markdown' },
            });
            if (response.ok) onAir = parseWorldwideSchedule(await response.text());
          }
        } else {
          const response = await fetch(activeMetadata.endpoint, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]), cache: 'no-store', headers });
          onAir = await readOnAir(response, activeMetadata);
        }
        if (!controller.signal.aborted) { setTrack(onAir); setLoading(false); }
      } catch {
        if (!controller.signal.aborted) { setTrack(null); setLoading(false); }
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) timer = setTimeout(refresh, nextDelay());
      }
    }

    const onVisibility = () => {
      if (!document.hidden && active) void refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    void refresh();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      controller.abort();
      clearTimeout(timer);
    };
  }, [metadata, active, compact]);

  const isNts = metadata?.provider === 'nts';
  const isShow = isNts || metadata?.provider === 'radiocult-live';
  // Fixed station identities, not album covers or changing programme artwork.
  const stationLogo = isNts
    ? { src: 'https://cdn.shopify.com/s/files/1/2193/5809/files/NTS-Logo-Black.png?v=1701357054', name: 'NTS' }
    : metadata?.provider === 'radiocult-live'
      ? { src: 'https://www.worldwidefm.net/image-placeholder.png', name: 'Worldwide FM' }
      : null;
  const isNova = metadata?.provider === 'nova-json';
  const isCampusSource = ['spinitron-reader','wxyc-reader','kcrw-json','campus-paris-reader','campus-json'].includes(metadata?.provider ?? '');
  const artKey = (metadata?.endpoint ?? '') + '|' + (track?.artist ?? '') + '|' + (track?.title ?? '');
  const failedUrls = failedArtwork.key === artKey ? failedArtwork.urls : [];
  const directArtwork = track?.artwork && !failedUrls.includes(track.artwork) ? track.artwork : undefined;
  const found = catalogueArtwork?.key === artKey ? catalogueArtwork.result : null;
  const matchedArtwork = found?.artwork && !failedUrls.includes(found.artwork) ? found.artwork : undefined;
  const displayedArtwork = directArtwork || matchedArtwork;
  const isMeuh = metadata?.provider === 'meuh-json';
  const usingCatalogue = (isNova || isCampusSource || isMeuh) && !directArtwork && !!matchedArtwork;
  const trackForSave = track ? { ...track, artwork: displayedArtwork } : null;
  const spotifyUrl = !isShow && track?.artist ? spotifyRadioSearchUrl(track.title, track.artist) : null;
  const spinitronPlaylistUrl = metadata?.provider === 'spinitron-reader'
    ? metadata.stationCode === 'KALX' ? 'https://programming.kalx.berkeley.edu/KALX/' : 'https://spinitron.com/' + metadata.stationCode + '/'
    : null;

  // A new image is only searched for if Nova has no usable official cover,
  // or if the official image fails to load in the browser.
  useEffect(() => {
    if (inline || (!isNova && !isCampusSource && !isMeuh) || !track?.artist || directArtwork || catalogueArtwork?.key === artKey) return;
    let mounted = true;
    void findNovaCatalogueArtwork(track.artist, track.title).then(result => {
      if (mounted) setCatalogueArtwork({ key: artKey, result });
    });
    return () => { mounted = false; };
  }, [inline, isNova, isCampusSource, isMeuh, track?.artist, track?.title, directArtwork, artKey, catalogueArtwork?.key]);

  if (inline) {
    const title = track ? [isShow ? '' : track.artist, track.title].filter(Boolean).join(' · ') : '';
    const display = track ? title + (track.kind === 'scheduled-show' ? ' (selon la grille)' : track.kind === 'last-confirmed' ? ' (dernier titre identifié)' : '') : loading ? 'Chargement…' : 'Informations momentanément indisponibles';
    return <span className="on-air-track" title={display}>{display}</span>;
  }

  const markArtworkFailed = () => {
    if (!displayedArtwork) return;
    setFailedArtwork(prev => ({
      key: artKey,
      urls: prev.key === artKey ? [...new Set([...prev.urls, displayedArtwork])] : [displayedArtwork],
    }));
  };
  const cover = stationLogo ? <img className="station-cover station-logo" src={stationLogo.src}
    alt={'Logo ' + stationLogo.name} width={88} height={88} loading="lazy" referrerPolicy="no-referrer" />
    : displayedArtwork ? <div className="station-cover-group">
    <BroadcastArtwork key={displayedArtwork} artwork={displayedArtwork} title={track?.title ?? ''} isNts={isShow}
      onFailure={markArtworkFailed} />
    {usingCatalogue && found?.storeUrl && <a className="station-cover-store" href={found.storeUrl}
      target="_blank" rel="noopener noreferrer" title="Voir ce morceau sur l’iTunes Store">Sur iTunes</a>}
  </div> : <div className="station-cover-placeholder" aria-hidden="true"><Disc3 size={31} strokeWidth={1.2} /></div>;

  if (compact) {
    return <div className="station-now-playing" aria-live="polite">
      <p className="eyebrow">{track?.kind === 'scheduled-show' ? 'ÉMISSION SELON LA GRILLE' : isShow ? 'ÉMISSION EN DIRECT' : spinitronPlaylistUrl && !track
        ? 'TITRES SUR SPINITRON' : track?.kind==='last-confirmed'
        ? 'DERNIER TITRE IDENTIFIÉ' : 'EN CE MOMENT'}</p>
      {spinitronPlaylistUrl && !track ? <div className="station-spinitron-fallback">
        <a className="text-link" href={spinitronPlaylistUrl} target="_blank" rel="noopener noreferrer">Voir les derniers titres sur Spinitron ↗</a>
      </div> : <div className="station-track-layout">
        {cover}
        {track ? <div className="station-track-copy">
          <strong className="station-track-title">{track.title}</strong>
          {!isShow && track.artist && <p className="station-track-artist">{track.artist}</p>}
          {isNova && track.playedAt && <p className="station-track-time">À {track.playedAt}, selon Nova</p>}
          {isCampusSource && track.kind==='last-confirmed' && track.playedAt && <p className="station-track-time">Dernier relevé vers {track.playedAt}, heure locale</p>}
          {!isShow && trackForSave && saveTrack(trackForSave)}
          {spotifyUrl && <a className="radio-spotify-link" href={spotifyUrl} target="_blank"
            rel="noopener noreferrer" aria-label={'Rechercher ' + track.title + ' de ' + track.artist + ' sur Spotify'}>
            Retrouver sur Spotify <ExternalLink size={13} aria-hidden="true" />
          </a>}
        </div> : <p className="station-track-unavailable">
          {loading ? (isShow ? 'Recherche de l’émission en cours…' : 'Recherche du titre en cours…') : isShow
            ? 'Émission indisponible pour le moment.' : 'Titre non confirmé par la station pour le moment.'}
        </p>}
      </div>}
    </div>;
  }
  return <div className="radio-track" aria-live="polite">
    <p className="eyebrow">{track?.kind === 'scheduled-show' ? 'Émission selon la grille' : isShow ? 'Émission en cours' : track?.kind==='last-confirmed' ? (isNova ? 'Dernier titre identifié chez Nova' : 'Dernier titre identifié') : 'À l’antenne'}</p>
    {track ? <div className="station-track-layout">
      {cover}
      <div className="station-track-copy"><strong>{track.title}</strong>{!isShow && track.artist && <p>{track.artist}</p>}{track.playedAt && <p>Diffusé à {track.playedAt}{isNova ? ', heure de Paris · selon Nova' : ', heure locale'}</p>}</div>
    </div>
      : stationLogo ? <div className="station-track-layout">{cover}<p>{loading ? 'Recherche de l’émission en cours…' : 'Émission indisponible pour le moment.'}</p></div>
      : <p>{isShow ? 'Émission indisponible pour le moment.' : isNova ? 'Aucun titre récent confirmé par Nova. Réessaie dans quelques instants.' : 'Titre indisponible pour le moment.'}</p>}
    {!isShow && trackForSave && saveTrack(trackForSave)}
    {spotifyUrl && track && <a className="radio-spotify-link" href={spotifyUrl}
      target="_blank" rel="noopener noreferrer"
      aria-label={'Rechercher ' + track.title + ' de ' + track.artist + ' sur Spotify'}>
      Retrouver sur Spotify <ExternalLink size={13} aria-hidden="true" />
    </a>}
    {isNova && <a className="text-link" href="https://www.nova.fr/cetait-quoi-ce-titre" target="_blank" rel="noopener noreferrer">Données de diffusion de Nova</a>}
    {metadata?.provider === 'radiocult-live' && <a className="text-link" href="https://www.worldwidefm.net/schedule" target="_blank" rel="noopener noreferrer">Voir la grille de Worldwide FM</a>}
    {isNts && <a className="text-link" href="https://www.nts.live/supporters" target="_blank" rel="noopener noreferrer">Titres en direct avec NTS Supporters ↗</a>}
  </div>;
}
