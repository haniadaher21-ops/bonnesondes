'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Bookmark, Disc3, GripVertical, Headphones, Heart, Maximize2, Menu, Minimize2, Music2, Play, Plus, Radio, ThumbsDown, X } from 'lucide-react';
import { archive, catalog, issues, live, parsePlaylist, personalPlaylist, playlists, stations, type Format, type Recommendation } from './content';

import { selectEdition } from '../editorial/edition.mjs';
import { editionImage } from '../editorial/edition-art.mjs';
import { editionShelf } from '../editorial/shelves.mjs';
import RadioTrack, { type OnAir } from './radio-track';
import { isHlsStream, loadHlsLibrary, supportsNativeHls, type HlsRadioPlayer } from './hls-radio';
import { installRadioMediaSession } from './radio-media-session.mjs';
import ProfileSync from './profile-sync';
import TastePreferences from './taste-preferences';
import { playableYouTubeId, youtubeEmbedSrc, youtubeThumbnailCandidates } from './youtube-player.mjs';
import { collectionRecommendations, restoreLibrary, toggleSaved, libraryStorageKey } from './library-store.mjs';
import { publishedRecords, randomOther, recordSpinFrames } from './discovery-play.mjs';
import { moveStationWithinGroup, normalizeStationOrder, shiftStationWithinGroup, stationOrderStorageKey } from './station-order.mjs';

const pages = [
  ['rotation', 'Sélection'], ['radio', 'Radios'], ['campus', 'Radios Campus'], ['playlists', 'Playlists'],
  ['live', 'Live'], ['mix', 'Mix'], ['editions', 'Archives'], ['library', 'Ma collection'],
] as const;
type Page = typeof pages[number][0] | 'archive' | 'preferences';
const radioMoodGroups = [
  { title: 'Découverte en tous genres', names: ['FIP', 'Radio La Belle Aventure', 'Radio Nova', 'Nouvo Nova', 'Radio Meuh'] },
  { title: 'Radios anglaises', names: ['Worldwide FM', 'NTS 1', 'NTS 2'] },
];
const featuredStationNames = radioMoodGroups.flatMap(group => group.names);
const topRadioNames = ['FIP', 'Radio Nova', 'NTS 1', 'Worldwide FM', 'Radio La Belle Aventure'];
function ParisClock() {
  const [stamp, setStamp] = useState('');
  useEffect(() => {
    const update = () => {
      const now = new Date();
      const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }).format(now);
      const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now);
      setStamp(date + ' · ' + time);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <time className="on-air-clock" aria-label="Date et heure de Paris">{stamp || '--/--/---- · --:--:--'}</time>;
}
const defaultStationNames = [...featuredStationNames, ...stations.map(item => item.name).filter(name => !featuredStationNames.includes(name))];
// Keep the previous campus/thematic order while applying the requested order of
// the two featured groups once. Subsequent changes remain browser-local.
const groupedStationOrderKey = stationOrderStorageKey + '.mood-v1';
const formatLabels: Record<Format, string> = {
  Album: 'Album', 'Radio show': 'DJ set / mix', Playlist: 'Playlist', 'Live session': 'Session live', Track: 'Morceau',
};
// For mixes and live performances, the source alone is the useful card label.
const recommendationLabel = (item: Recommendation) =>
  item.format === 'Radio show' || item.format === 'Live session'
    ? item.source
    : formatLabels[item.format] + (item.format === 'Album' ? '' : ' · ' + item.source);

const viewLabels: Record<string, string> = {
  Saved: 'Favoris', 'All discoveries': 'Toutes les découvertes',
  Loved: 'Coup de cœur', Interesting: 'Intéressant', 'Not for me': 'Pas pour moi',
  'Worth revisiting': 'À réécouter',
};
const reactions = ['Loved', 'Not for me'] as const;
// Keep existing localStorage/profile reaction values readable for older collections.
type Reaction = 'Loved' | 'Interesting' | 'Not for me' | 'Worth revisiting';
type Entry = { saved?: boolean; reaction?: Reaction };
type Library = { entries: Record<string, Entry>; playlists: Recommendation[]; radioTracks: Record<string, Recommendation>; curators: string[]; savedItems: Record<string, Recommendation> };
const emptyLibrary: Library = { entries: {}, playlists: [], radioTracks: {}, curators: [], savedItems: {} };
const storageKey = libraryStorageKey;
// All still-available catalogues are used once to recover bookmarks saved with
// the previous library format (which remembered IDs but not complete cards).
const bundledRecommendations = [...catalog, ...issues.flatMap(edition => [
  edition.featured, ...edition.albums, ...edition.mixes, ...edition.playlists, ...edition.live,
])];
const dateLabel = (value: string) => new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium', timeZone: 'UTC',
}).format(new Date(value + 'T12:00:00Z'));
const displayMinutes = (minutes: number) => Math.ceil(minutes) + ' min';
const editionCover = (coverImageId?: string) => {
  const art = editionImage(coverImageId);
  return {
    src: (process.env.NEXT_PUBLIC_BASE_PATH ?? '') + (art?.file ?? '/art/mix-semaine.jpg'),
    alt: art?.alt ?? 'Illustration musicale de l’édition',
  };
};
function SourceLink({ item, children }: { item: { url: string }; children: ReactNode }) {
  return <a className="text-link" href={item.url} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={15} /></a>;
}

function Player({ item }: { item: Recommendation }) {
  if (item.embed?.provider !== 'spotify') return null;
  return <iframe className="spotify-frame" loading="lazy"
    title={'Lecteur : ' + item.title}
    src={'https://open.spotify.com/embed/' + (item.format === 'Album' ? 'album/' : 'playlist/') + item.embed.id + '?locale=fr'}
    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    allowFullScreen />;
}

function PersistentYouTubePlayer({ item, expanded, onResize, onClose }: {
  item: Recommendation | null; expanded: boolean; onResize: () => void; onClose: () => void;
}) {
  const videoId = item?.embed?.provider === 'youtube' ? item.embed.id : null;
  const src = videoId ? youtubeEmbedSrc(videoId) : undefined;
  if (!src || !item) return null;
  // One iframe, outside the conditionally rendered tabs: changing #mix / #live /
  // #radio never destroys it or resets the playhead.
  return <aside className={'video-dock' + (expanded ? ' video-dock-expanded' : '')}
    aria-label="Lecteur YouTube persistant" role="region">
    <div className="video-dock-bar">
      <div className="video-dock-heading"><strong>Vidéo en cours</strong><span title={item.title}>{item.title}</span></div>
      <div className="video-dock-controls">
        <button type="button" className="video-dock-button" onClick={onResize}
          title={expanded ? 'Réduire le lecteur' : 'Agrandir le lecteur'}
          aria-label={expanded ? 'Réduire le lecteur YouTube' : 'Agrandir le lecteur YouTube'}>
          {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <button type="button" className="video-dock-button" onClick={onClose}
          title="Arrêter et fermer" aria-label="Arrêter la vidéo et fermer le lecteur YouTube"><X size={18} /></button>
      </div>
    </div>
    <iframe key={videoId} className="video-dock-iframe"
      title={'Lecteur YouTube : ' + item.title}
      src={src} loading="eager" referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
      allowFullScreen />
    <div className="video-dock-foot">
      <span>Le son continue quand tu changes de rubrique.</span>
      <a href={item.url} target="_blank" rel="noopener noreferrer">Ouvrir sur YouTube <ArrowUpRight size={13} /></a>
    </div>
  </aside>;
}

function PersistentMixPlayer({ item, onClose }: { item: Recommendation | null; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const audio = item?.audio;
  const source = audio?.provider === 'podcast'
    && ['proxycast.radiofrance.fr', 'audio.audiomeans.fr'].includes(new URL(audio.url).hostname)
    ? audio.url : undefined;
  const soundcloud = audio?.provider === 'soundcloud'
    && new URL(audio.url).hostname === 'soundcloud.com'
    ? 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(audio.url)
      + '&auto_play=true&hide_related=true&show_comments=false&show_reposts=false&visual=false'
    : undefined;
  if (!item || (!source && !soundcloud)) return null;
  return <aside className="video-dock mix-dock" aria-label="Lecteur de mix persistant" role="region">
    <div className="video-dock-bar">
      <div className="video-dock-heading"><strong>Mix en cours</strong><span title={item.title}>{item.title}</span></div>
      <div className="video-dock-controls">
        <button type="button" className="video-dock-button" onClick={onClose}
          title="Arrêter et fermer" aria-label="Arrêter le mix et fermer le lecteur"><X size={18} /></button>
      </div>
    </div>
    {source
      ? <audio key={item.id} className="mix-dock-audio" src={source}
          autoPlay controls preload="metadata" onError={() => setFailed(true)} />
      : <iframe key={item.id} className="mix-dock-soundcloud"
          title={'Écouter ' + item.title + ' sur SoundCloud'}
          src={soundcloud} allow="autoplay" loading="eager" />}
    {failed && <p className="mix-dock-error" role="status">Lecture indisponible ici. Tu peux ouvrir l’épisode à sa source.</p>}
    <div className="video-dock-foot">
      <span>La lecture continue pendant la navigation.</span>
      <a href={item.url} target="_blank" rel="noopener noreferrer">Source <ArrowUpRight size={13} /></a>
    </div>
  </aside>;
}

function Artwork({ item, index = 0 }: { item: Recommendation; index?: number }) {
  const [failed, setFailed] = useState(false);
  const [thumbnailAttempt, setThumbnailAttempt] = useState(0);
  const thumbnails = youtubeThumbnailCandidates(item.embed?.provider === 'youtube' ? item.embed.id : undefined);
  // Use the actual video ID for every YouTube item. Live sessions previously
  // had no artwork, and hqdefault (4:3) often leaves thick black letterboxing.
  const artworkUrl = thumbnails.length ? thumbnails[thumbnailAttempt] : item.artwork;
  const handleArtworkError = () => {
    if (thumbnails.length && thumbnailAttempt < thumbnails.length - 1) {
      setThumbnailAttempt(attempt => attempt + 1);
    } else {
      setFailed(true);
    }
  };
  return <div className={`artwork ${item.format === 'Album' ? 'artwork-album' : ''} artwork-${index % 3}`}>
    {artworkUrl && !failed
      ? <img key={artworkUrl} src={artworkUrl} alt="" loading="lazy" onError={handleArtworkError} />
      : <Disc3 size={91} strokeWidth={0.65} aria-hidden="true" />}
  </div>;
}

function Section({ label, title, children, id }: { label?: string; title: string; children: ReactNode; id?: string }) {
  return <section className="editorial-section" id={id}>
    <header className="section-heading">{label && <p className="eyebrow">{label}</p>}<h2>{title}</h2></header>
    {children}
  </section>;
}

export default function Journal() {
  const [page, setPage] = useState<Page>('rotation');
  const [issue, setIssue] = useState(issues[0]);
  const [archivedEditionDate, setArchivedEditionDate] = useState<string | null>(null);
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [ready, setReady] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selected, setSelected] = useState<Recommendation | null>(null);
  const [activeVideo, setActiveVideo] = useState<Recommendation | null>(null);
  const [activeMix, setActiveMix] = useState<Recommendation | null>(null);
  const [videoExpanded, setVideoExpanded] = useState(false);
  const [recordIndex, setRecordIndex] = useState(0);
  const [recordSpinning, setRecordSpinning] = useState(false);
  const recordTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [radioSpinning, setRadioSpinning] = useState(false);
  const [rouletteResult, setRouletteResult] = useState('');
  const rouletteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    recordTimers.current.forEach(clearTimeout);
    if (rouletteTimer.current !== null) clearTimeout(rouletteTimer.current);
  }, []);
  const [station, setStation] = useState(stations.find(item => item.name === 'FIP') ?? stations[0]);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [radioVolume, setRadioVolume] = useState(0.65);
  const [stationOrder, setStationOrder] = useState<string[]>(defaultStationNames);
  const [stationOrderReady, setStationOrderReady] = useState(false);
  const draggingStation = useRef<string | null>(null);
  const [stationDropTarget, setStationDropTarget] = useState<string | null>(null);
  const [radioOpen, setRadioOpen] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const radioAudioRef = useRef<HTMLAudioElement>(null);
  const hlsRadioRef = useRef<HlsRadioPlayer | null>(null);
  const radioPlaybackGeneration = useRef(0);
  const [playlistError, setPlaylistError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [curator, setCurator] = useState('');
  const [genre, setGenre] = useState('');
  const [season, setSeason] = useState('');
  const [shelfMood, setShelfMood] = useState('');
  const [libraryView, setLibraryView] = useState('Saved');
  const [format, setFormat] = useState('');
  const [mood, setMood] = useState('');
  const [source, setSource] = useState('');
  const [duration, setDuration] = useState('');
  const modal = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const readHash = () => {
      const hash = location.hash.slice(1);
      const match = pages.find(([name]) => name === hash);
      const editionDate = hash.startsWith('editions/') ? hash.slice('editions/'.length) : null;
      const archived = editionDate && issues.some(edition => edition.startsOn === editionDate);
      setArchivedEditionDate(archived ? editionDate : null);
      setPage(editionDate ? 'editions' : hash === 'archive' || hash === 'preferences' ? hash : match?.[0] ?? 'rotation');
      setMobileOpen(false);
      if (match || editionDate || hash === 'archive' || hash === 'preferences') window.scrollTo({ top: 0, behavior: 'instant' });
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    const updateEdition = () => setIssue(selectEdition(issues) ?? issues[0]);
    updateEdition();
    const editionTimer = setInterval(updateEdition, 1000);
    window.addEventListener('focus', updateEdition);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setLibrary(restoreLibrary(JSON.parse(raw), bundledRecommendations) as Library);
    } catch {
      setStorageMessage('Impossible de lire ta collection dans ce navigateur.');
    }
    setReady(true);
    return () => {
      window.removeEventListener('hashchange', readHash);
      window.removeEventListener('focus', updateEdition);
      clearInterval(editionTimer);
    };
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(groupedStationOrderKey);
      const legacy = stored === null ? localStorage.getItem(stationOrderStorageKey) : null;
      const parsed = stored !== null ? JSON.parse(stored) : legacy ? JSON.parse(legacy) : [];
      const saved = stored !== null ? parsed : [...featuredStationNames, ...(Array.isArray(parsed) ? parsed : [])];
      setStationOrder(normalizeStationOrder(defaultStationNames, saved));
    } catch {
      setStationOrder(defaultStationNames);
      setStorageMessage('Impossible de retrouver l’ordre personnalisé des radios.');
    }
    setStationOrderReady(true);
  }, []);

  useEffect(() => {
    if (!stationOrderReady) return;
    try { localStorage.setItem(groupedStationOrderKey, JSON.stringify(stationOrder)); }
    catch { setStorageMessage('Impossible d’enregistrer l’ordre des radios sur ce navigateur.'); }
  }, [stationOrder, stationOrderReady]);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(storageKey, JSON.stringify(library)); }
    catch { setStorageMessage('Ce navigateur n’a pas pu enregistrer les changements apportés à ta collection.'); }
  }, [library, ready]);

  useEffect(() => {
    const dialog = modal.current;
    if (selected && !dialog?.open) {
      dialog?.showModal();
      dialog?.querySelector('button')?.focus();
    }
    if (!selected && dialog?.open) dialog.close();
  }, [selected]);

  const updateEntry = (id: string, update: (entry: Entry) => Entry) => {
    setLibrary(state => ({ ...state, entries: { ...state.entries, [id]: update(state.entries[id] ?? {}) } }));
  };
  const toggleReaction = (id: string, reaction: 'Loved' | 'Not for me') => {
    updateEntry(id, entry => ({...entry, reaction: entry.reaction === reaction ? undefined : reaction}));
  };

  const save = (item: Recommendation) => setLibrary(state => toggleSaved(state, item) as Library);

  const currentRadioTrack = ({ title, artist, artwork }: OnAir, sourceName: string): Recommendation => ({
    id: 'radio-track:' + JSON.stringify([title, artist ?? ''].map(value => value.trim().normalize().toLowerCase())),
    title,
    creator: artist,
    format: 'Track',
    artwork,
    source: sourceName,
    url: 'https://open.spotify.com/search/' + encodeURIComponent([title, artist].filter(Boolean).join(' ')),
  });
  const favoriteCurator = (name: string) => setLibrary(state => ({
    ...state, curators: state.curators.includes(name) ? state.curators.filter(value => value !== name) : [...state.curators, name],
  }));

  const orderedStations = stationOrder
    .map(name => stations.find(item => item.name === name))
    .filter((item): item is typeof stations[number] => Boolean(item));
  const visibleStations = orderedStations.filter(item => page === 'campus'
    ? item.category === 'campus' : item.category !== 'campus');
  const visibleStationNames = visibleStations.map(item => item.name);
  const stationGroups = page === 'campus' ? [{ title: '', items: visibleStations }] : [
    ...radioMoodGroups.map(group => ({ title: group.title, items: visibleStations.filter(item => group.names.includes(item.name)) })),
    { title: 'Radios thématiques', items: visibleStations.filter(item => !featuredStationNames.includes(item.name)) },
  ];

  const shelf = editionShelf(issues, issue, 'playlists', [...playlists, ...library.playlists]);
  const liveShelf = editionShelf(issues, issue, 'live', live);

  const addPlaylist = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const id = parsePlaylist(field('url'));
    if (!id) return setPlaylistError('Saisis un lien de playlist Spotify depuis open.spotify.com.');
    if (shelf.some(item => parsePlaylist(item.url) === id)) {
      return setPlaylistError('Cette playlist figure déjà dans ta sélection.');
    }
    const item = personalPlaylist(id, field('title'), field('curator'), field('mood'), field('season'), field('genre'));
    setLibrary(state => ({ ...state, playlists: [...state.playlists, item] }));
    setShowAdd(false);
    setPlaylistError('');
    setCurator(''); setGenre(''); setSeason(''); setShelfMood('');
  };

  useEffect(() => {
    if (radioAudioRef.current) radioAudioRef.current.volume = 0.65;
  }, []);

  // Preload the HLS engine when entering Radios so a click normally starts
  // the FIP stream without waiting for an external script.
  useEffect(() => {
    if (page === 'radio') void loadHlsLibrary().catch(() => {});
  }, [page]);

  // Register media-session actions for system pause/play keys, Bluetooth
  // headsets and the lock-screen controls. The audio element remains mounted
  // while navigating between tabs, so the hardware keys keep working.
  useEffect(() => {
    if (!radioOpen || activeMix || activeVideo) return;
    const audio = radioAudioRef.current;
    if (!audio) return;
    return installRadioMediaSession(audio, station.name, {
      artwork: (process.env.NEXT_PUBLIC_BASE_PATH ?? '') + '/bonnes-ondes-mark.svg',
      onError: () => setAudioError(true),
    });
  }, [radioOpen, station.name, activeMix, activeVideo]);

  // Keep the audio element mounted before a user clicks « Écouter »:
  // calling play() in that same trusted event enables one-click listening.
  const stopRadio = () => {
    if (rouletteTimer.current !== null) clearTimeout(rouletteTimer.current);
    rouletteTimer.current = null;
    setRadioSpinning(false);
    setRouletteResult('');
    radioPlaybackGeneration.current += 1;
    hlsRadioRef.current?.destroy();
    hlsRadioRef.current = null;
    const audio = radioAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setRadioOpen(false);
  };

  const startVideo = (item: Recommendation) => {
    if (item.embed?.provider !== 'youtube' || !playableYouTubeId(item.embed.id)) return;
    const id = item.embed.id;
    // Starting the same video again must not remount the iframe and lose position.
    setActiveVideo(current => current?.embed?.provider === 'youtube' && current.embed.id === id ? current : item);
    setVideoExpanded(false);
    setActiveMix(null);
    stopRadio();
    setSelected(null);
  };

  const startMix = (item: Recommendation) => {
    if (!item.audio) return;
    setActiveMix(current => current?.id === item.id ? current : item);
    setActiveVideo(null);
    setVideoExpanded(false);
    stopRadio();
    setSelected(null);
  };

  const tune = (next: typeof station) => {
    if (rouletteTimer.current !== null) clearTimeout(rouletteTimer.current);
    rouletteTimer.current = null;
    setRadioSpinning(false);
    setRouletteResult('');
    const audio = radioAudioRef.current;
    const request = ++radioPlaybackGeneration.current;
    hlsRadioRef.current?.destroy();
    hlsRadioRef.current = null;
    setAudioError(false);
    // Invoke play() from the same click for MP3 and native Safari HLS.
    // For Chrome/Firefox, HLS.js is preloaded on entering the Radios tab.
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (next.stream && isHlsStream(next.stream)) {
        if (supportsNativeHls(audio)) {
          audio.src = next.stream;
          void audio.play().catch(() => {
            if (request === radioPlaybackGeneration.current) setAudioError(true);
          });
        } else {
          void loadHlsLibrary().then(Hls => {
            if (request !== radioPlaybackGeneration.current) return;
            if (!Hls.isSupported()) {
              setAudioError(true);
              return;
            }
            const hls = new Hls({ enableWorker: true });
            hlsRadioRef.current = hls;
            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (data.fatal && request === radioPlaybackGeneration.current) setAudioError(true);
            });
            hls.loadSource(next.stream!);
            hls.attachMedia(audio);
            void audio.play().catch(() => {
              if (request === radioPlaybackGeneration.current) setAudioError(true);
            });
          }).catch(() => {
            if (request === radioPlaybackGeneration.current) setAudioError(true);
          });
        }
      } else if (next.stream) {
        audio.src = next.stream;
        void audio.play().catch(() => {
          if (request === radioPlaybackGeneration.current) setAudioError(true);
        });
      }
    }
    setActiveVideo(null);
    setActiveMix(null);
    setStation(next);
    setRadioOpen(true);
  };

  const surpriseRadio = (campusOnly = false) => {
    if (rouletteTimer.current !== null) return;
    const pool = stations.filter(item => item.stream && (!campusOnly || item.category === 'campus'));
    const next = randomOther(pool, station.name, 'name') as typeof station | undefined;
    if (!next) return;
    // Keep playback in the original click: delayed audio.play() can be blocked on mobile.
    tune(next);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRouletteResult(next.name);
      return;
    }
    setRouletteResult('');
    setRadioSpinning(true);
    rouletteTimer.current = setTimeout(() => {
      rouletteTimer.current = null;
      setRadioSpinning(false);
      setRouletteResult(next.name);
    }, 1350);
  };

  const toggleRadioPlayback = () => {
    const audio = radioAudioRef.current;
    if (radioPlaying && audio) { audio.pause(); return; }
    if (radioOpen && audio && audio.src && !audioError) {
      void audio.play().catch(() => setAudioError(true));
    } else tune(station);
  };
  const changeRadioVolume = (volume: number) => {
    setRadioVolume(volume);
    if (radioAudioRef.current) radioAudioRef.current.volume = volume;
  };

  const saveButton = (item: Recommendation, className = 'icon-button', showTrackLabel = false) => {
    const saved = !!library.entries[item.id]?.saved;
    return <button type="button" className={className} onClick={() => save(item)}
      aria-label={saved ? 'Retirer des favoris : ' + item.title : 'Ajouter aux favoris : ' + item.title} aria-pressed={saved}
      disabled={!ready}>
      <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
      {showTrackLabel && <span>{saved ? 'Morceau enregistré' : 'Enregistrer le morceau'}</span>}
      {className === 'hero-save' && <span>{saved ? 'Enregistré' : 'Enregistrer'}</span>}
    </button>;
  };

  const reactionButtons = (item: Recommendation) => {
    const reaction = library.entries[item.id]?.reaction;
    return <div className="reaction-buttons" role="group" aria-label={'Ton avis sur ' + item.title}>
      <button type="button" className="reaction-button reaction-love" title="Coup de cœur"
        aria-label={'Coup de cœur : ' + item.title} aria-pressed={reaction === 'Loved'}
        disabled={!ready} onClick={() => toggleReaction(item.id, 'Loved')}>
        <Heart size={18} fill={reaction === 'Loved' ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
      <button type="button" className="reaction-button reaction-dislike" title="Je n’aime pas"
        aria-label={'Je n’aime pas : ' + item.title} aria-pressed={reaction === 'Not for me'}
        disabled={!ready} onClick={() => toggleReaction(item.id, 'Not for me')}>
        <ThumbsDown size={18} fill={reaction === 'Not for me' ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
    </div>;
  };

  const cards = (items: Recommendation[], withPlayers = false, compact = false) => <div className={compact ? 'card-grid card-grid-compact' : 'card-grid'}>
    {items.map((item, index) => <article className={compact ? 'music-card music-card-compact' : 'music-card'} key={item.id}>
      {item.embed?.provider === 'youtube' && playableYouTubeId(item.embed.id)
        ? <button type="button" className="video-launch" onClick={() => startVideo(item)}
            aria-label={'Lire ' + item.title + ' dans le lecteur YouTube persistant'}
            aria-pressed={activeVideo?.embed?.provider === 'youtube' && activeVideo.embed.id === item.embed.id}>
            <Artwork item={item} index={index} />
            <span className="video-launch-overlay"><span className="video-launch-play"><Play size={23} fill="currentColor" /></span>Lire ici</span>
          </button>

        : item.audio
        ? <button type="button" className="video-launch mix-launch" onClick={() => startMix(item)}
            aria-label={'Lire ' + item.title + ' dans le lecteur de mix persistant'}
            aria-pressed={activeMix?.id === item.id}>
            <Artwork item={item} index={index} />
            <span className="video-launch-overlay"><span className="video-launch-play"><Play size={23} fill="currentColor" /></span>Écouter ici</span>
          </button>
        : withPlayers && item.embed ? <Player item={item} /> : item.format === 'Album' && item.url.startsWith('https://open.spotify.com/album/')
        ? <a className="album-cover-link" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={'Écouter '+item.title+' sur Spotify'}><Artwork item={item} index={index} /></a>
        : <Artwork item={item} index={index} />}
      <div className="card-body">
        <div className="flex justify-between items-center gap-2">
          <p className="eyebrow">{recommendationLabel(item)}</p>
          <div className="card-feedback">{reactionButtons(item)}{saveButton(item)}</div>
        </div>
        <h3>{item.format === 'Album' ? <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={'Écouter '+item.title+' sur Spotify'}>{item.title}</a> : <button onClick={() => setSelected(item)}>{item.title}</button>}</h3>
        {item.creator && <p className="creator">{[item.creator, item.publisher].filter(Boolean).join(' · ')}</p>}
        {(item.date || item.minutes) && <p className="metadata">{[item.date && dateLabel(item.date), item.minutes && displayMinutes(item.minutes)].filter(Boolean).join(' · ')}</p>}
        {item.note && <p className="card-note">{item.note}</p>}
        {(item.mood || item.season || item.genre) && <p className="tags">{[item.genre, item.mood, item.season].filter(Boolean).join(' · ')}</p>}
        <div className="card-actions">
          <button onClick={() => setSelected(item)} className="text-link">Infos tracks <ArrowRight size={14} /></button>
          <SourceLink item={item}>{item.format === 'Track' ? 'Rechercher sur Spotify' : item.format === 'Album' ? 'Écouter sur Spotify' : item.embed?.provider==='youtube' ? 'Ouvrir sur YouTube' : item.source}</SourceLink>
        </div>
      </div>
    </article>)}
  </div>;

  const options = (items: Recommendation[], key: 'mood' | 'source' | 'creator' | 'season' | 'genre') =>
    [...new Set(items.flatMap(item => item[key] ? [item[key]] : []))].sort((a, b) => a.localeCompare(b));
  const filter = (label: string, value: string, set: (v: string) => void, values: string[]) =>
    <label className="filter">{label}<select value={value} onChange={event => set(event.target.value)}>
      <option value="">Tout</option>{values.map(option => <option key={option} value={option}>{option in formatLabels ? formatLabels[option as Format] : option}</option>)}
    </select></label>;

  const all = collectionRecommendations(
    [...bundledRecommendations, ...library.playlists, ...Object.values(library.radioTracks)],
    library.savedItems,
  ) as Recommendation[];
  const shelfResults = shelf.filter(item => (!curator || (curator === '★ Créateurs favoris'
    ? library.curators.includes(item.creator ?? '') : item.creator === curator))
    && (!genre || item.genre === genre) && (!season || item.season === season) && (!shelfMood || item.mood === shelfMood));
  const libraryResults = all.filter(item => {
    const entry = library.entries[item.id];
    const inView = libraryView === 'All discoveries' || (libraryView === 'Saved' && entry?.saved)
      || entry?.reaction === libraryView;
    return inView && (!format || item.format === format) && (!mood || item.mood === mood)
      && (!source || item.source === source) && (!duration || (item.minutes != null && item.minutes <= Number(duration)));
  });
  // Published editions are immutable snapshots, not a collection of mutable recommendations.
  // Include the active week as well, so visitors can open an issue directly by date.
  const browsableEditions = issues.filter(edition => edition.startsOn <= issue.startsOn)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const archivedIssue = browsableEditions.find(edition => edition.startsOn === archivedEditionDate);
  const featured = issue.featured;
  const records = publishedRecords(browsableEditions, issue.startsOn) as { item: Recommendation; number: string; startsOn: string }[];
  const activeRecordIndex = records.length ? recordIndex % records.length : 0;
  const record = records[activeRecordIndex];
  const moveRecord = (delta: number) => {
    if (records.length) setRecordIndex((activeRecordIndex + delta + records.length) % records.length);
  };
  const spinRecord = () => {
    if (!record || recordTimers.current.length || records.length < 2) return;
    const next = randomOther(records.map((row, index) => ({ index, id: row.item.id })), record.item.id, 'id');
    if (!next) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRecordIndex(next.index);
      return;
    }
    setRecordSpinning(true);
    const frames = recordSpinFrames(records.length, activeRecordIndex, next.index);
    let elapsed = 0;
    recordTimers.current = frames.map((frame, i) => {
      elapsed += frame.delay;
      return setTimeout(() => {
        setRecordIndex(frame.index);
        if (i === frames.length - 1) {
          recordTimers.current = [];
          setRecordSpinning(false);
        }
      }, elapsed);
    });
  };
  const recordCrate = record && <section className="record-crate" aria-label="Bac à disques">
    <div className={"crate-sleeves" + (recordSpinning ? " crate-spinning" : "")}>
      {records.length > 1 && <div className="crate-back crate-back-left" aria-hidden="true"><Artwork key={records[(activeRecordIndex + records.length - 1) % records.length].item.id} item={records[(activeRecordIndex + records.length - 1) % records.length].item} /></div>}
      {records.length > 2 && <div className="crate-back crate-back-right" aria-hidden="true"><Artwork key={records[(activeRecordIndex + 1) % records.length].item.id} item={records[(activeRecordIndex + 1) % records.length].item} /></div>}
      <button type="button" className="crate-front" disabled={recordSpinning} onClick={() => setSelected(record.item)} aria-label={'Ouvrir la fiche de ' + record.item.title}><Artwork key={record.item.id} item={record.item} /></button>
    </div>
    <div className="crate-copy">
      <p className="eyebrow">LE BAC À DISQUES</p>
      <h2>Fouille dans les bacs.</h2>
      <div className="crate-record" aria-live={recordSpinning ? "off" : "polite"} aria-busy={recordSpinning}>
        <p className="eyebrow">ÉDITION N° {record.number}</p>
        <h3>{record.item.title}</h3>
        <p>{record.item.creator}</p>
      </div>
      <div className="crate-actions">
        <button type="button" className="primary" onClick={spinRecord} disabled={recordSpinning || records.length < 2}><Disc3 size={18} /> Piocher un disque</button>
        <button className="crate-arrow" type="button" onClick={() => moveRecord(-1)} disabled={recordSpinning || records.length < 2} aria-label="Disque précédent">←</button>
        <button className="crate-arrow" type="button" onClick={() => moveRecord(1)} disabled={recordSpinning || records.length < 2} aria-label="Disque suivant">→</button>
      </div>
      <div className="crate-links" inert={recordSpinning}><a className="text-link" href={record.item.url} target="_blank" rel="noopener noreferrer">Écouter <ArrowUpRight size={14} /></a><button type="button" className="text-link" onClick={() => setSelected(record.item)}>En savoir plus</button>{saveButton(record.item)}</div>
    </div>
  </section>;
  const radioRoulette = (campusOnly = false) => <div className="radio-roulette">
    <button type="button" className={"roulette-dial" + (radioSpinning ? " roulette-dial-spinning" : "")} aria-label="Tourner le bouton pour découvrir une radio" disabled={radioSpinning} onClick={() => surpriseRadio(campusOnly)}><span aria-hidden="true">FM</span><i aria-hidden="true" /></button>
    <div className="roulette-copy"><p className="eyebrow">LE HASARD DES ONDES</p><h2>Tourne le bouton.</h2><p className="roulette-result" aria-live="polite">{radioSpinning ? 'Recherche…' : rouletteResult}</p></div>
    <button className="primary" type="button" disabled={radioSpinning} onClick={() => surpriseRadio(campusOnly)}><Radio size={18} /> Radio surprise</button>
  </div>;

  return <>
    <a className="skip-link" href="#main-content">Aller au contenu</a>
    <div className="on-air-banner">
      <div className="on-air-inner">
        <strong className="on-air-label"><span aria-hidden="true" className="on-air-square" /> SUR LES ONDES</strong>
        <div className="on-air-stations" aria-label="Radios en direct">
          {topRadioNames.map(name => {
            const item = stations.find(candidate => candidate.name === name);
            return item && <button type="button" key={name} onClick={() => tune(item)}
              aria-pressed={station.name === name && radioOpen}
              className={station.name === name ? 'on-air-selected' : undefined}>
              {name === 'Radio La Belle Aventure' ? 'La Belle Aventure' : name}
            </button>;
          })}
        </div>
        <ParisClock />
      </div>
    </div>
    <div className="on-air-player" aria-label="Lecteur radio horizontal">
      <div className="on-air-inner on-air-player-inner">
        <button className="on-air-play" type="button" aria-label={(radioPlaying ? 'Mettre en pause ' : 'Écouter ') + station.name}
          onClick={toggleRadioPlayback}>{radioPlaying ? 'Ⅱ' : '▶'} {station.name}</button>
        <input type="range" min="0" max="1" step=".01" value={radioVolume}
          aria-label="Volume de la radio" onChange={event => changeRadioVolume(Number(event.target.value))} />
        <div className="on-air-now">
          <span className="on-air-prefix">À L’ANTENNE | </span>
          {station.metadata ? <RadioTrack key={station.name} metadata={station.metadata} inline active={radioOpen && radioPlaying} saveTrack={() => null} /> : <span>Informations indisponibles</span>}
        </div>
        <a className="on-air-source" href={station.url} target="_blank" rel="noopener noreferrer">SITE DE LA RADIO ↗</a>
      </div>
      {audioError && <p className="on-air-error" role="status">Lecture indisponible ici. Réessaie ou ouvre le site de la radio.</p>}
    </div>
    <header className="masthead">
      <div className="shell nav-inner">
        <a className="brand" href="#rotation" aria-label="Accueil Bonnes Ondes"><img className="brand-mark" src={(process.env.NEXT_PUBLIC_BASE_PATH ?? '') + '/bonnes-ondes-mark.svg'} alt="" width="33" height="33" />Bonnes Ondes<span className="brand-dot">.</span></a>
        <button className="menu-button icon-button" onClick={() => setMobileOpen(!mobileOpen)} aria-expanded={mobileOpen} aria-controls="main-nav" aria-label="Afficher ou masquer le menu">{mobileOpen ? <X /> : <Menu />}</button>
        <nav id="main-nav" aria-label="Navigation principale" className={mobileOpen ? 'nav-open' : ''}>
          {pages.map(([key, label]) => <a href={'#' + key} key={key} aria-current={page === key || ((page === 'preferences' || page === 'archive') && key === 'library') ? 'page' : undefined}
            className={key === 'library' ? 'library-nav' : undefined}>
            {key === 'library' && <Bookmark size={15} />}{label}
          </a>)}
        </nav>
      </div>
    </header>

    <main className="shell" id="main-content">
      {storageMessage && <p className="empty" role="status">{storageMessage}</p>}
      {page === 'rotation' && <>
        <div className="issue-line"><span>Journal musical</span><span>N° {issue.number} <b> / </b> <a className="issue-date-link" href={"#editions/" + issue.startsOn} aria-label={"Voir l’édition du " + dateLabel(issue.startsOn)}>{issue.label}</a></span></div>
        <header className="intro">
          <h1>Bonnes Ondes<span>.</span></h1>
          <div className="intro-aside"><h2>La sélection de la semaine</h2><p>Des disques, des radios et des concerts choisis chaque semaine.</p>
            <a className="text-link" href="#essential-albums">Voir la sélection <ArrowDown size={15} /></a></div>
        </header>
        <article className="feature">
          <div className="feature-art"><img key={issue.coverImageId}
            src={editionCover(issue.coverImageId).src} alt={editionCover(issue.coverImageId).alt} /></div>
          <div className="feature-copy">
            <p className="eyebrow">Mix de la semaine</p>
            <h2>{featured.title}</h2>
            <p className="feature-meta">{featured.source} {featured.date && ' / ' + dateLabel(featured.date)}</p>
            <p className="feature-note">{featured.note}</p>
            <div className="flex flex-wrap gap-3 items-center">
              {featured.audio
                ? <button className="primary" type="button" onClick={() => startMix(featured)}><Play size={15} fill="currentColor" /> Écouter le mix</button>
                : featured.embed?.provider === 'youtube' && playableYouTubeId(featured.embed.id)
                ? <button className="primary" type="button" onClick={() => startVideo(featured)}><Play size={15} fill="currentColor" /> Écouter le mix</button>
                : <a className="primary" href={featured.url} target="_blank" rel="noopener noreferrer"><Play size={15} fill="currentColor" /> Écouter le mix</a>}
              {saveButton(featured, 'hero-save')}
              {reactionButtons(featured)}
            </div>
            <button className="text-link feature-notes" onClick={() => setSelected(featured)}>Infos tracks <ArrowRight size={14} /></button>
          </div>
        </article>
        <Section label="DISQUES" title="Trois albums essentiels" id="essential-albums">{cards(issue.albums)}</Section>
        {recordCrate}
        <Section label="SUR LES ONDES" title="Mix de la semaine">{cards(issue.mixes, true)}</Section>
        <Section label="SUR SPOTIFY" title="Les playlists de la semaine">{cards(issue.playlists, true)}</Section>
        <Section label="LIVE" title="Performances à découvrir">{cards(issue.live.slice(0, 3), true)}</Section>
      </>}

      {page === 'editions' && <>
        <PageHeading label="LES ÉDITIONS" title="Archives des éditions" />
        {!archivedIssue && recordCrate}
        {archivedIssue ? <>
          <a className="text-link editions-back" href="#editions"><ArrowRight className="editions-back-icon" size={16} /> Toutes les éditions</a>
          <div className="edition-detail-heading">
            <p className="eyebrow">ÉDITION N° {archivedIssue.number}{archivedIssue.startsOn === issue.startsOn ? ' · ÉDITION ACTUELLE' : ''}</p>
            <h2>Semaine du {dateLabel(archivedIssue.startsOn)}</h2>
            <p>{archivedIssue.label}</p>
            <img className="edition-detail-cover" src={editionCover(archivedIssue.coverImageId).src}
              alt={editionCover(archivedIssue.coverImageId).alt} loading="lazy" />
          </div>
          <Section label="DISQUES" title="Albums recommandés">{cards(archivedIssue.albums)}</Section>
          <Section label="SUR LES ONDES" title="Mix de la semaine">
            <p className="edition-featured-note">Mix de la semaine : <strong>{archivedIssue.featured.title}</strong></p>
            {cards(archivedIssue.mixes, true)}
          </Section>
          <Section label="SUR SPOTIFY" title="Playlists">{cards(archivedIssue.playlists, true)}</Section>
          <Section label="LIVE" title="Performances à découvrir">{cards(archivedIssue.live, true)}</Section>
        </> : <>
          <div className="edition-list" role="list" aria-label="Éditions classées par date, de la plus récente à la plus ancienne">
            {browsableEditions.map(edition => <a role="listitem" key={edition.startsOn}
              className="edition-list-item" href={'#editions/' + edition.startsOn}
              aria-label={'Voir l’édition du ' + dateLabel(edition.startsOn)}>
              <span className="edition-list-number">N° {edition.number}</span>
              <img className="edition-list-cover" src={editionCover(edition.coverImageId).src}
                alt="" loading="lazy" />
              <span className="edition-list-main">
                <strong>{dateLabel(edition.startsOn)}</strong>
                <span>{edition.label}</span>
              </span>
              
              {edition.startsOn === issue.startsOn && <span className="edition-list-current">En cours</span>}
              <ArrowRight size={19} aria-hidden="true" />
            </a>)}
          </div>
        </>}
      </>}

      {(page === 'radio' || page === 'campus') && <>
        <PageHeading label="EN DIRECT" title={page === 'campus' ? 'Radios Campus' : 'Radios'} />
        {radioRoulette(page === 'campus')}
        <div className="station-reorder-toolbar">
          <p>Fais glisser <GripVertical size={15} aria-hidden="true" /> pour déplacer une radio{page === 'radio' ? ' dans sa catégorie' : ''}. Sur mobile ou au clavier, utilise les flèches.</p>
          <button className="text-link" type="button" onClick={() =>
            setStationOrder(order => {
              const group = new Set(visibleStationNames);
              const defaultOrder = defaultStationNames.filter(name => group.has(name));
              let index = 0;
              return order.map(name => group.has(name) ? defaultOrder[index++] : name);
            })} disabled={!stationOrderReady}>
            Réinitialiser l’ordre
          </button>
        </div>
        {stationGroups.filter(group => group.items.length > 0).map((group, groupIndex) => {
          const groupNames = group.items.map(item => item.name);
          return <section className="station-group" key={group.title || 'campus'} aria-label={group.title || 'Radios Campus'}>
            {group.title && <h2 className="station-group-title">{group.title}</h2>}
            <div className={'station-grid' + (page === 'radio' && groupIndex === 0 ? ' station-grid-discovery' : '')}>
          {group.items.map((item, index) => <article className={
            'station' + (stationDropTarget === item.name ? ' station-drop-target' : '')
          } key={item.name}
            onDragOver={event => {
              if (!draggingStation.current || draggingStation.current === item.name || !groupNames.includes(draggingStation.current)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setStationDropTarget(item.name);
            }}
            onDrop={event => {
              const dragged = draggingStation.current;
              if (!dragged || !groupNames.includes(dragged)) return;
              event.preventDefault();
              setStationOrder(order => moveStationWithinGroup(order, groupNames, dragged, item.name));
              draggingStation.current = null;
              setStationDropTarget(null);
            }}>
            <div className="station-card-top">
              <Radio size={22} aria-hidden="true" />
              <div className="station-order-controls">
                <button type="button" className="station-drag-handle" draggable={stationOrderReady}
                  title={'Faire glisser ' + item.name + ' pour la déplacer'}
                  aria-label={'Faire glisser ' + item.name + ' pour la déplacer'}
                  onDragStart={event => {
                    draggingStation.current = item.name;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', item.name);
                  }}
                  onDragEnd={() => { draggingStation.current = null; setStationDropTarget(null); }}>
                  <GripVertical size={19} aria-hidden="true" />
                </button>
                <button type="button" className="station-shift" aria-label={'Monter ' + item.name}
                  title="Monter" disabled={!stationOrderReady || index === 0}
                  onClick={() => setStationOrder(order => shiftStationWithinGroup(order, groupNames, item.name, -1))}>
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
                <button type="button" className="station-shift" aria-label={'Descendre ' + item.name}
                  title="Descendre" disabled={!stationOrderReady || index === group.items.length - 1}
                  onClick={() => setStationOrder(order => shiftStationWithinGroup(order, groupNames, item.name, 1))}>
                  <ArrowDown size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="eyebrow">{item.label}</p><h2>{item.name}</h2>
            <RadioTrack metadata={item.metadata} compact
              saveTrack={track => saveButton(currentRadioTrack(track, item.name), 'text-link radio-save', true)} />
            {item.playlistUrl && <a className="text-link" href={item.playlistUrl}
              target="_blank" rel="noopener noreferrer">
              Voir les titres sur le site de la radio <ArrowUpRight size={14} aria-hidden="true" />
            </a>}
            {item.stream || item.embed
              ? <button className="text-link" onClick={() => tune(item)}><Play size={14} /> Écouter</button>
              : <SourceLink item={item}>Écouter sur le site de la radio</SourceLink>}
          </article>)}
            </div>
          </section>;
        })}
      </>}

      {page === 'playlists' && <>
        <PageHeading label="SÉLECTIONS INDÉPENDANTES" title="Playlists" />
        <div className="shelf-toolbar">
          <div className="filters">
            {filter('Créateur', curator, setCurator, ['★ Créateurs favoris', ...options(shelf, 'creator')])}
            {filter('Genre', genre, setGenre, options(shelf, 'genre'))}
            {filter('Ambiance', shelfMood, setShelfMood, options(shelf, 'mood'))}
            {filter('Saison', season, setSeason, options(shelf, 'season'))}
          </div>
          <button className="primary" onClick={() => setShowAdd(!showAdd)} aria-expanded={showAdd} disabled={!ready}><Plus size={17} /> Ajouter une playlist</button>
        </div>
        {showAdd && <form className="add-form" onSubmit={addPlaylist}>
          <label className="wide">Lien de la playlist Spotify<input name="url" type="url" required placeholder="https://open.spotify.com/playlist/…" /></label>
          <label>Titre<input name="title" maxLength={120} /></label><label>Créateur<input name="curator" maxLength={80} /></label>
          <label>Genre<input name="genre" maxLength={40} /></label><label>Ambiance<input name="mood" maxLength={40} /></label>
          <label>Saison<input name="season" maxLength={40} /></label>
          {playlistError && <p role="alert" className="wide form-error">{playlistError}</p>}
          <div className="wide"><button type="submit" className="primary">Ajouter à la collection</button></div>
        </form>}
        {library.curators.length > 0 && <div className="favorite-list"><strong>Créateurs favoris</strong>
          {library.curators.map(name => <button className="tag-button" key={name} onClick={() => setCurator(name)}>{name}</button>)}
        </div>}
        {shelfResults.length ? cards(shelfResults, true) : <p className="empty">Aucune playlist ne correspond à ces filtres.</p>}
      </>}

      {page === 'live' && <>
        <PageHeading label="SESSIONS ET REPRISES" title="Live" />
        {cards(liveShelf, true)}
      </>}

      {page === 'mix' && <>
        <PageHeading label="SUR LES ONDES" title="Mix" />
        {cards(issue.mixes, true)}
      </>}

      {page === 'archive' && <>
        <PageHeading label="À RÉÉCOUTER" title="Historique d’écoute" />
        {archive.length ? cards(archive, false, true) : <p className="empty">Aucun contenu dans l’historique pour le moment.</p>}
      </>}

      {page === 'library' && <>
        <PageHeading label="TES FAVORIS" title="Ma collection" />
        <div className="collection-layout">
          <section className="collection-content" aria-label="Tes découvertes enregistrées">
            <a className="text-link" href="#preferences">Modifier mon profil musical <ArrowRight size={14} /></a>
            <div className="filters library-filters">
              <label className="filter">Afficher<select value={libraryView} onChange={event => setLibraryView(event.target.value)}>
                {['Saved', 'All discoveries', ...reactions].map(value => <option key={value} value={value}>{viewLabels[value]}</option>)}
              </select></label>
              {filter('Format', format, setFormat, [...new Set(all.map(item => item.format))])}
              {filter('Ambiance', mood, setMood, options(all, 'mood'))}
              {filter('Source', source, setSource, options(all, 'source'))}
              <label className="filter">Durée d’écoute<select value={duration} onChange={event => setDuration(event.target.value)}>
                <option value="">Toutes les durées</option><option value="15">Jusqu’à 15 min</option>
                <option value="60">Jusqu’à 1 h</option><option value="180">Jusqu’à 3 h</option>
              </select></label>
            </div>
            {libraryResults.length ? cards(libraryResults, false, true) : <p className="empty">{libraryView === 'Saved' && !Object.values(library.entries).some(entry => entry.saved) ? 'Utilise le marque-page d’une recommandation pour la retrouver ici.' : 'Aucune découverte ne correspond à ces filtres.'}</p>}
          </section>
          <aside className="history-panel" aria-labelledby="history-panel-title">
            <div className="history-panel-heading">
              <p className="eyebrow">À RÉÉCOUTER</p>
              <h2 id="history-panel-title">Historique d’écoute</h2>
              <p>Les sélections conservées dans les anciennes archives.</p>
            </div>
            {archive.length ? <ol className="history-list" aria-label="Historique d’écoute défilant">
              {archive.map((item, index) => <li key={item.id}>
                <button type="button" className="history-entry" onClick={() => setSelected(item)}>
                  <span className="history-art"><Artwork item={item} index={index} /></span>
                  <span className="history-entry-copy">
                    <strong>{item.title}</strong>
                    <span>{item.creator || item.source}</span>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </li>)}
            </ol> : <p className="history-empty">Aucun contenu archivé pour le moment.</p>}
            <a className="text-link history-full-link" href="#archive">Voir tout l’historique <ArrowRight size={15} /></a>
          </aside>
        </div>
      </>}
      {page === 'preferences' && <>
        <PageHeading title="Mon profil musical" label="PRÉFÉRENCES" />
        <TastePreferences library={library} recommendations={all} libraryReady={ready} />
      </>}
    </main>

    <div className="shell"><ProfileSync library={library} recommendations={all} ready={ready} visible={page === 'preferences'} /></div>
    <footer className="shell footer"><a className="brand" href="#rotation"><img className="brand-mark" src={(process.env.NEXT_PUBLIC_BASE_PATH ?? '') + '/bonnes-ondes-mark.svg'} alt="" width="30" height="30" />Bonnes Ondes<span className="brand-dot">.</span></a><span>JOURNAL MUSICAL INDÉPENDANT</span></footer>

    <PersistentMixPlayer key={activeMix?.id ?? 'empty'} item={activeMix} onClose={() => setActiveMix(null)} />
    <PersistentYouTubePlayer item={activeVideo} expanded={videoExpanded}
      onResize={() => setVideoExpanded(value => !value)} onClose={() => { setActiveVideo(null); setVideoExpanded(false); }} />

    <aside className={'radio-dock' + ((activeVideo || activeMix) ? ' radio-dock-with-video' : '')} aria-label="Lecteur radio">
      <div className="dock-expanded" hidden={!radioOpen}>
        {radioOpen && <>
          <div className="dock-radio-header">
            <span className="dock-live-label"><span className="on-air-square" aria-hidden="true" /> DIRECT</span>
            <div className="dock-station-picker">
              <span className="dock-station-name" aria-hidden="true">{station.name}</span>
              <svg className="dock-station-chevron" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <select className="dock-station-select" aria-label="Choisir une station" value={station.name} onChange={event => {
                const next = stations.find(item => item.name === event.target.value);
                if (next) tune(next);
              }}>{stations.map(item => <option key={item.name}>{item.name}</option>)}</select>
            </div>
            <button type="button" className="dock-close" onClick={stopRadio} aria-label="Fermer le lecteur radio"><X size={18} /></button>
          </div>
          {!station.metadata && station.playlistUrl && <a className="text-link" href={station.playlistUrl} target="_blank" rel="noopener noreferrer">Voir les titres sur le site de la radio ↗</a>}
          {station.metadata && <RadioTrack key={station.name} metadata={station.metadata} active={radioPlaying}
            saveTrack={track => saveButton(currentRadioTrack(track, station.name), 'text-link radio-save', true)} />}
        </>}
        <audio ref={radioAudioRef} controls preload="none" hidden={!radioOpen || !station.stream}
          onPlay={() => setRadioPlaying(true)} onPause={() => setRadioPlaying(false)} onEnded={() => setRadioPlaying(false)}
          onVolumeChange={event => setRadioVolume(event.currentTarget.volume)}
          onError={() => { setRadioPlaying(false); setAudioError(true); }} />
        {radioOpen && <>
          {station.stream && <div className="dock-custom-controls">
            <button type="button" className="dock-play" onClick={toggleRadioPlayback}
              aria-label={(radioPlaying ? 'Mettre en pause ' : 'Écouter ') + station.name}>
              {radioPlaying ? <span className="dock-pause-symbol" aria-hidden="true" /> : <Play size={17} fill="currentColor" aria-hidden="true" />}
            </button>
            <label className="dock-volume"><span>VOLUME</span><input type="range" min="0" max="1" step=".01"
              value={radioVolume} aria-label="Volume du lecteur radio" onChange={event => changeRadioVolume(Number(event.target.value))} /></label>
            <span className="dock-stream-status">{radioPlaying ? 'EN DIRECT' : 'EN PAUSE'}</span>
          </div>}
          {!station.stream && station.embed && <iframe className="radio-frame" title={station.name + ' en direct'} src={station.embed} allow="autoplay" />}
          {audioError && <p role="status">{isHlsStream(station.stream)
            ? 'Le direct FIP ne peut pas démarrer dans ce navigateur. Essaie Play ou ouvre le site de FIP.'
            : 'Le flux n’a pas démarré. Utilise Play dans le lecteur ou essaie le site de la station.'}</p>}
          <div className="dock-source"><SourceLink item={station}>Site de la radio</SourceLink></div>
        </>}
      </div>
      {!radioOpen && <button className="dock-toggle" onClick={() => tune(station)}><span className="on-air-square" aria-hidden="true" /> <span>LECTEUR RADIO</span><Headphones size={17} aria-hidden="true" /><Plus size={14} aria-hidden="true" /></button>}
    </aside>

    <dialog ref={modal} onClose={() => setSelected(null)} onClick={event => {
      if (event.target === event.currentTarget) setSelected(null);
    }} aria-labelledby="listening-title">
      {selected && <div className="dialog-content">
        <button className="icon-button close-dialog" onClick={() => setSelected(null)} aria-label="Fermer les infos tracks" autoFocus><X size={22} /></button>
        <p className="eyebrow">{recommendationLabel(selected)}</p>
        <h2 id="listening-title">{selected.title}</h2>
        {selected.creator && <p className="creator">{[selected.creator, selected.publisher].filter(Boolean).join(' · ')}</p>}
        {(selected.date || selected.minutes) && <p className="metadata">{[selected.date && dateLabel(selected.date), selected.minutes && displayMinutes(selected.minutes)].filter(Boolean).join(' · ')}</p>}
        {selected.note && <p>{selected.note}</p>}
        {selected.format === 'Live session' && selected.liveDetailsUrl && <a className="text-link" href={selected.liveDetailsUrl} target="_blank" rel="noopener noreferrer">En savoir plus sur {selected.liveDetailsSource || 'la performance'} <ArrowUpRight size={13}/></a>}
        {selected.format === 'Album' ? (selected.editorialQuote || selected.editorialUrl) && <div className="why">
          {selected.editorialQuote && <><p className="eyebrow">CE QU’EN DIT LA PRESSE</p><p>« {selected.editorialQuote} »</p></>}
          {(selected.editorialQuoteUrl || selected.editorialUrl) && <a className="text-link" href={selected.editorialQuoteUrl || selected.editorialUrl} target="_blank" rel="noopener noreferrer">En savoir plus sur {selected.editorialQuoteSource || selected.editorialSource || 'le média'} <ArrowUpRight size={15} /></a>}
        </div> : selected.format !== 'Radio show' && selected.format !== 'Live session' && selected.reason && <div className="why"><p className="eyebrow">POURQUOI ON L’A CHOISI</p><p>{selected.reason}</p></div>}
        {selected.format === 'Album' && Array.isArray(selected.soundsLike) && selected.soundsLike.length > 0 && <div className="sounds-like">
          <p className="eyebrow">SOUNDS LIKE</p>
          <div className="sounds-like-artists">{selected.soundsLike.map(artist => <a key={artist.name} href={'https://open.spotify.com/search/' + encodeURIComponent(artist.name)} target="_blank" rel="noopener noreferrer" title={'Rechercher ' + artist.name + ' sur Spotify'}>{artist.name}<ArrowUpRight size={12}/></a>)}</div>
        </div>}
        {(selected.format === 'Radio show' || selected.format === 'Live session') && <>
          {selected.mixGenres?.length ? <div className="mix-genres"><p className="eyebrow">UNIVERS MUSICAL</p><p>{selected.mixGenres.join(' · ')}</p></div> : null}
          {selected.format === 'Live session' && selected.liveHighlights?.length ? <div className="mix-genres"><p className="eyebrow">À L’ÉCOUTE</p><p>{selected.liveHighlights.join(' · ')}</p></div> : null}
          {Array.isArray(selected.listeningTracks) && selected.listeningTracks.length >= (selected.format === 'Live session' ? 2 : 1) && <div className="mix-tracks">
            <p className="eyebrow">{selected.format === 'Live session' ? 'SETLIST' : 'TRACKLIST'}</p>
            <ol>{selected.listeningTracks.slice(0,5).map((track,i)=><li key={i}><a href={'https://open.spotify.com/search/' + encodeURIComponent(track.artist+' '+track.title)} target="_blank" rel="noopener noreferrer"><strong>{track.artist}</strong> — {track.title}</a></li>)}</ol>
            {selected.listeningTracks.length > 5 && <details><summary className="text-link">Voir les {selected.listeningTracks.length} morceaux</summary><ol start={6}>{selected.listeningTracks.slice(5).map((track,i)=><li key={i}><a href={'https://open.spotify.com/search/' + encodeURIComponent(track.artist+' '+track.title)} target="_blank" rel="noopener noreferrer"><strong>{track.artist}</strong> — {track.title}</a></li>)}</ol></details>}
            {selected.tracklistUrl && <a className="text-link" href={selected.tracklistUrl} target="_blank" rel="noopener noreferrer">Voir la source <ArrowUpRight size={13}/></a>}
          </div>}
        </>}
        {selected.audio
          ? <button className="primary" type="button" onClick={() => startMix(selected)}><Play size={15} fill="currentColor" /> Écouter ici</button>
          : selected.embed?.provider === 'youtube'
          ? <button className="primary" type="button" onClick={() => startVideo(selected)}>
              <Play size={15} fill="currentColor" /> Lire dans le lecteur YouTube
            </button>
          : <Player item={selected} />}
        <div className="dialog-actions"><SourceLink item={selected}>{selected.format === 'Track' ? 'Rechercher sur Spotify' : selected.format === 'Album' ? 'Écouter sur Spotify' : (selected.embed ? 'Ouvrir sur ' : 'Écouter sur ') + selected.source}</SourceLink>
          {saveButton(selected)}</div>
        <div className="feedback">
          <div className="dialog-reactions"><span>Ton avis</span>{reactionButtons(selected)}</div>
          {selected.format === 'Playlist' && selected.creator && <button className="text-link" aria-pressed={library.curators.includes(selected.creator)}
            onClick={() => favoriteCurator(selected.creator!)}><Music2 size={16} />{library.curators.includes(selected.creator) ? 'Retirer ce créateur des favoris' : 'Ajouter ce créateur aux favoris'}</button>}
        </div>
      </div>}
    </dialog>
  </>;
}

function PageHeading({ label, title }: { label: string; title: string }) {
  return <header className="page-heading"><p className="eyebrow">{label}</p><h1>{title}<span>.</span></h1></header>;
}
