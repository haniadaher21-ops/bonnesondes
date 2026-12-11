import legacyCatalog from '../editorial/legacy-catalog.json';
import legacyEdition from '../editorial/legacy.json';
import publishedEditions from '../editorial/editions.json';
import { readPublishedEditions } from '../editorial/edition.mjs';

export type Format = 'Album' | 'Radio show' | 'Playlist' | 'Live session' | 'Track';

export interface Recommendation {
  id: string;
  title: string;
  creator?: string;
  format: Format;
  source: string;
  publisher?: string;
  url: string;
  artwork?: string;
  editorialSource?: string;
  editorialUrl?: string;
  editorialQuote?: string;
  editorialQuoteSource?: string;
  editorialQuoteUrl?: string;
  soundsLike?: { name: string; url: string }[];
  listeningTracks?: { artist: string; title: string }[];
  tracklistUrl?: string;
  mixGenres?: string[];
  liveHighlights?: string[];
  liveDetailsUrl?: string;
  liveDetailsSource?: string;
  date?: string;
  minutes?: number;
  mixStyle?: 'rnb'|'soul'|'blues'|'pop'|'light-house'|'funk';
  viewCount?: number;
  mood?: string;
  season?: string;
  genre?: string;
  note?: string;
  reason?: string;
  embed?: { provider: 'spotify' | 'youtube'; id: string };
  audio?: { provider: 'podcast' | 'soundcloud'; url: string };
}

const playlist = (id: string, title: string, creator: string, details: Partial<Recommendation> = {}): Recommendation => ({
  id: 'spotify-' + id, title, creator, format: 'Playlist', source: 'Spotify',
  url: 'https://open.spotify.com/playlist/' + id, embed: { provider: 'spotify', id }, ...details,
});

export const { albums, mixes, playlists, live, archive } = legacyCatalog as Record<
  'albums' | 'mixes' | 'playlists' | 'live' | 'archive', Recommendation[]
>;

interface Edition {
  number: string;
  coverImageId?: string;
  startsOn: string;
  publishedAt?: string;
  label: string;
  featured: Recommendation;
  albums: Recommendation[];
  mixes: Recommendation[];
  playlists: Recommendation[];
  live: Recommendation[];
}

export const issues: Edition[] = [{
  ...legacyEdition, featured: mixes[0], albums, mixes, playlists: playlists.slice(0, 2), live: live.slice(0, 3),
}];

export const catalog = [...new Map([...albums, ...mixes, ...playlists, ...live, ...archive].map(item => [item.id, item])).values()];
const drafts = (Array.isArray(publishedEditions) ? publishedEditions : []) as (Omit<Edition, 'featured'> & { featuredId: string })[];
for (const draft of readPublishedEditions(drafts, legacyEdition, catalog)) {
  const featured = draft.mixes.find(item => item.id === draft.featuredId)!;
  issues.push({ ...draft, featured });
}

export type RadioMetadata =
  | { provider: 'radio-france' | 'azuracast' | 'meuh-json'; endpoint: string }
  | { provider: 'nts'; endpoint: string; channel: '1' | '2' }
  | { provider: 'nova-json'; endpoint: string; station: 'nova' | 'nouvo-nova' | 'nova-lanuit' | 'nova-soul' | 'nova-classics' }
  | { provider: 'spinitron-reader'; endpoint: string; timezone: string; stationCode: 'KALX' | 'WRBB' | 'KZSC' | 'WNYU' }
  | { provider: 'kcrw-json' | 'wxyc-reader'; endpoint: string }
  | { provider: 'campus-json'; endpoint: string; station: 'wknc' | 'wfmu' | 'wxyc' }
  | { provider: 'campus-paris-reader' | 'radiocult-live'; endpoint: string };

export interface Station {
  name: string;
  label: string;
  description: string;
  url: string;
  stream?: string;
  metadata?: RadioMetadata;
  embed?: string;
  category?: 'campus';
  playlistUrl?: string;
}
// Official Radio France Open API liveStream values for the themed FIP channels.
const fipStreams: Record<number, string> = {
  64: 'fiprock', 66: 'fipgroove', 74: 'fipelectro',
};
const fip = (name: string, station: number, description: string): Station => ({
  name, label: 'Radio France', description, url: 'https://www.radiofrance.fr/fip',
  stream: 'https://stream.radiofrance.fr/' + fipStreams[station] + '/' + fipStreams[station] + '_hifi.m3u8',
  metadata: { provider: 'radio-france', endpoint: 'https://api.radiofrance.fr/livemeta/pull/' + station },
});

export const stations: Station[] = [
  {
    name: 'FIP', label: 'Radio France', description: 'Une radio parisienne à la discothèque éclectique.',
    url: 'https://www.radiofrance.fr/fip',
    stream: 'https://stream.radiofrance.fr/fip/fip_hifi.m3u8',
    metadata: { provider: 'radio-france', endpoint: 'https://api.radiofrance.fr/livemeta/pull/7' },
  },
  { name: 'NTS 1', label: 'NTS', description: 'Le premier canal de NTS en direct.', url: 'https://www.nts.live/', stream: 'https://stream-relay-geo.ntslive.net/stream',
    metadata: { provider: 'nts', endpoint: 'https://www.nts.live/api/v2/live', channel: '1' },
  },
  { name: 'Radio La Belle Aventure', label: 'Indépendante', description: 'Une radio bretonne éclectique, soutenue par ses auditeurs.', url: 'https://www.radiolabelleaventure.com/', stream: 'https://flux.radiolabelleaventure.com/listen/radio_la_belle_aventure/radio.mp3',
    metadata: { provider: 'azuracast', endpoint: 'https://flux.radiolabelleaventure.com/api/nowplaying/radio_la_belle_aventure' },
  },
  { name: 'Radio Nova', label: 'Nova', description: 'Le Grand Mix, de la soul et du reggae au rap et à l’électro.',
    url: 'https://www.nova.fr/radios/radio-nova/', stream: 'https://novazz.ice.infomaniak.ch/novazz-128.mp3',
    metadata: { provider: 'nova-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/nova-nowplaying', station: 'nova' } },
  fip('FIP Groove', 66, 'La soul, le funk et les disques qu’ils ont inspirés.'),
  { name: 'Nouvo Nova', label: 'Nova', description: 'Les nouveautés choisies par l’équipe de Nova.',
    url: 'https://www.nova.fr/radios/nouvo-nova/', stream: 'https://nova-nouvo.ice.infomaniak.ch/nova-nouvo-128.mp3',
    metadata: { provider: 'nova-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/nova-nowplaying', station: 'nouvo-nova' } },
  fip('FIP Rock', 64, 'Le rock, des classiques aux marges.'),
  { name: 'Nova Soul', label: 'Nova', description: 'Les classiques et les nouvelles voix de la soul.',
    url: 'https://www.nova.fr/radios/nova-soul/', stream: 'https://nova-soul.ice.infomaniak.ch/nova-soul-128.mp3',
    metadata: { provider: 'nova-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/nova-nowplaying', station: 'nova-soul' } },
  { name: 'Nova Classics', label: 'Nova', description: 'Les morceaux cultes et les classiques du Grand Mix de Nova.',
    url: 'https://www.nova.fr/radios/nova-classics/', stream: 'https://nova-vnt.ice.infomaniak.ch/nova-vnt-128.mp3',
    metadata: { provider: 'nova-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/nova-nowplaying', station: 'nova-classics' } },
  { name: 'Nova la nuit', label: 'Nova', description: 'Grooves rares et versions longues à la nuit tombée.',
    url: 'https://www.nova.fr/radios/nova-lanuit/', stream: 'https://nova-ln.ice.infomaniak.ch/nova-ln-128.mp3',
    metadata: { provider: 'nova-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/nova-nowplaying', station: 'nova-lanuit' } },
  fip('FIP Electro', 74, 'Les musiques électroniques, du downtempo au club.'),
  { name: 'NTS 2', label: 'NTS', description: 'Le deuxième canal de NTS en direct.', url: 'https://www.nts.live/', stream: 'https://stream-relay-geo.ntslive.net/stream2',
    metadata: { provider: 'nts', endpoint: 'https://www.nts.live/api/v2/live', channel: '2' },
  },
  {
    name: 'Worldwide FM', label: 'Londres · Indépendante',
    description: 'La radio de Gilles Peterson : soul, jazz, grooves du monde et nouveaux talents.',
    url: 'https://www.worldwidefm.net/',
    stream: 'https://worldwide-fm.radiocult.fm/stream',
    metadata: {provider:'radiocult-live',endpoint:'https://api.radiocult.fm/api/station/worldwide-fm/schedule/live'}, 
  },
  { name: 'Radio Meuh', label: 'La Clusaz · Indépendante', description: 'Une sélection éclectique de pépites, soul, grooves et musiques du monde.', url: 'https://www.radiomeuh.com/', stream: 'https://radiomeuh.ice.infomaniak.ch/radiomeuh-128.mp3', metadata: { provider: 'meuh-json', endpoint: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/meuh-nowplaying' }, playlistUrl: 'https://www.radiomeuh.com/' },
  // College radio and independent broadcasters. Streams are public HTTPS
  // station feeds; a browser player may still be restricted by the broadcaster.
  {
    name: 'WNYU 89.1', category: 'campus', label: 'New York University · College radio',
    description: 'Pop alternative, indie et expérimentations musicales, sélectionnées par les étudiants de NYU.',
    url: 'https://wnyu.org/home',
    stream: 'https://www.wnyu-ice-cast-relay.com/wnyu.mp3',
    playlistUrl: 'https://spinitron.com/WNYU/',
    metadata: {provider:'spinitron-reader',endpoint:'https://r.jina.ai/https://spinitron.com/WNYU/',timezone:'America/New_York',stationCode:'WNYU'},
  },
  {
    name: 'WKNC 88.1', category: 'campus', label: 'NC State University · College radio',
    description: 'Rock indépendant, pop alternative et scènes underground de Caroline du Nord.',
    url: 'https://wknc.org/stream-hd1/',
    stream: 'https://streaming.live365.com/a45877',
    playlistUrl: 'https://playlist.wknc.org/listen/playlist/1',
    metadata: {provider:'campus-json',endpoint:new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/campus-nowplaying',station:'wknc'},
  },
  {
    name: 'KCRW Eclectic24', category: 'campus', label: 'Los Angeles · Indépendante',
    description: 'La sélection continue des DJ de KCRW : soul, pop, indie et découvertes inattendues.',
    url: 'https://www.kcrw.com/shows/eclectic24/latest',
    stream: 'https://streams.kcrw.com/e24_mp3',
    metadata: {provider:'kcrw-json',endpoint:'https://tracklist-api.kcrw.com/Music/all/1'},
  },
  {
    name: 'KALX 90.7', category: 'campus', label: 'UC Berkeley · College radio',
    description: 'Une radio libre et éclectique, entre pépites indépendantes, raretés et émissions de passionnés.',
    url: 'https://www.kalx.berkeley.edu/media/live-streaming/',
    stream: 'https://stream.kalx.berkeley.edu:8443/kalx-128.mp3',
    metadata: {provider:'spinitron-reader',endpoint:'https://r.jina.ai/https://programming.kalx.berkeley.edu/KALX/',timezone:'America/Los_Angeles',stationCode:'KALX'}, 
  },
  {
    name: 'WNUR 89.3', category: 'campus', label: 'Northwestern · College radio',
    description: 'Rock indépendant, jazz, hip-hop et expérimentations musicales depuis Evanston.',
    url: 'https://wnur.northwestern.edu/stream/',
    stream: 'https://stream.rcs.revma.com/w4pmmfkdx4zuv',
    playlistUrl: 'https://www.wnur.org/recent-playlists',
  },
  {
    name: 'WRBB 104.9', category: 'campus', label: 'Northeastern · College radio',
    description: 'Les sélections étudiantes de Boston, entre R&B, hip-hop, indie, pop et découvertes.',
    url: 'https://wrbbradio.org/',
    stream: 'https://audio-edge-qse4n.yyz.g.radiomast.io/dafd1179-5404-4939-9c1c-a014c6964254',
    metadata: {provider:'spinitron-reader',endpoint:'https://r.jina.ai/https://spinitron.com/WRBB/',timezone:'America/New_York',stationCode:'WRBB'}, 
  },
  {
    name: 'WFMU', category: 'campus', label: 'New Jersey · Indépendante',
    description: 'Radio freeform culte : raretés, musique sans frontières et programmes très personnels.',
    url: 'https://wfmu.org/',
    stream: 'https://stream0.wfmu.org/freeform-128k',
    playlistUrl: 'https://wfmu.org/now-playing-widget.html',
    metadata: {provider:'campus-json',endpoint:new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/campus-nowplaying',station:'wfmu'},
  },
  {
    name: 'KZSC 88.1', category: 'campus', label: 'UC Santa Cruz · College radio',
    description: 'Soul, funk, hip-hop, jazz et sélection musicale libre de Santa Cruz.',
    url: 'https://kzsc.org/listen/',
    stream: 'https://kzscfms1-geckohost.radioca.st/kzschigh',
    metadata: {provider:'spinitron-reader',endpoint:'https://r.jina.ai/https://spinitron.com/KZSC/',timezone:'America/Los_Angeles',stationCode:'KZSC'}, 
  },
  {
    name: 'WXYC 89.3', category: 'campus', label: 'UNC Chapel Hill · College radio',
    description: 'Une programmation aventureuse, des émissions thématiques et des découvertes inattendues.',
    url: 'https://wxyc.org/listen/',
    stream: 'https://audio-mp3.ibiblio.org/wxyc.mp3',
    metadata: {provider:'campus-json',endpoint:new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://nzgmncknivttoskakbvp.supabase.co').origin + '/functions/v1/campus-nowplaying',station:'wxyc'},
  },
];

export function parsePlaylist(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.origin === 'https://open.spotify.com') {
      return url.pathname.match(/^\/(?:intl-[a-z]+\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)?.[1];
    }
  } catch {}
}

export function personalPlaylist(id: string, title: string, curator: string, mood: string, season: string, genre: string) {
  return playlist(id, title || 'Playlist Spotify', curator, { mood, season, genre });
}
