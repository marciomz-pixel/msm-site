// Immutable Opaque-Box E2E Specification Oracle for MSM Engenharia e Consultoria
// Derived strictly from ORIGINAL_REQUEST.md, PROJECT.md, and E2E Specification Mining.
// NEVER imports or reads scripts/build.mjs, src/templates/*, or src/data/*.

export const SITE_URL = 'https://msm-engenharia.vercel.app';

export const BUSINESS = {
  name: 'MSM Engenharia e Consultoria',
  responsible: 'Marcio Menezes',
  role: 'Engenheiro Mecânico',
  crea: 'CREA-RJ 1990105174',
  creaNumber: '1990105174',
  artTerm: 'ART',
  phoneDisplay: '(21) 97621-5799',
  whatsappPrefix: 'https://wa.me/5521976215799',
  email: 'msmengenhariaeconsultoria@gmail.com',
  instagramHandle: '@msm_engenharia_e_consultoria',
  instagramUrl: 'https://instagram.com/msm_engenharia_e_consultoria',
  serviceArea: 'Rio de Janeiro',
};

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAdviDj8fvKeJtnxQcEPjSwhW1aXxF_zyk',
  authDomain: 'msm-engenharia.firebaseapp.com',
  projectId: 'msm-engenharia',
  storageBucket: 'msm-engenharia.firebasestorage.app',
  messagingSenderId: '240377068296',
  appId: '1:240377068296:web:99706345517328deb20abd',
};

export const EMAILJS_CONFIG = {
  serviceId: 'service_c8481qo',
  templateId: 'template_21kc9gr',
  publicKey: '9oUF3FQzzs0SF87Kv',
};

export const PRESERVED_ASSETS = [
  'assets/logo.png',
  'assets/favicon.png',
  'assets/hero.png',
  'assets/marcio.png',
];

export const DERIVED_ICONS = [
  { path: 'assets/favicon-32.png', width: 32, height: 32 },
  { path: 'assets/apple-touch-icon.png', width: 180, height: 180 },
];

export const SERVICES = [
  {
    index: '01',
    slug: 'consultoria-em-manutencao',
    route: '/servicos/consultoria-em-manutencao',
    file: 'servicos/consultoria-em-manutencao.html',
    selectValue: 'Consultoria em manutenção',
    image: '/assets/servicos/consultoria-em-manutencao.png',
    norms: [
      /\bPPCM\b/i,
      /\bRCM\b/i,
      /NBR\s*5462|ISO\s*5500[01]|\bSAE\b/i,
    ],
  },
  {
    index: '02',
    slug: 'refrigeracao-e-ar-condicionado',
    route: '/servicos/refrigeracao-e-ar-condicionado',
    file: 'servicos/refrigeracao-e-ar-condicionado.html',
    selectValue: 'Refrigeração e ar condicionado',
    image: '/assets/servicos/refrigeracao-e-ar-condicionado.png',
    norms: [
      /\bPMOC\b/i,
      /13\.?589/,
      /NBR\s*16401|RE\s*09|ANVISA|3\.?523/i,
    ],
  },
  {
    index: '03',
    slug: 'ventilacao-e-exaustao',
    route: '/servicos/ventilacao-e-exaustao',
    file: 'servicos/ventilacao-e-exaustao.html',
    selectValue: 'Ventilação e exaustão',
    image: '/assets/servicos/ventilacao-e-exaustao.png',
    norms: [
      /NBR\s*14518/i,
      /NBR\s*16401|NR[-\s]?15|ASHRAE/i,
    ],
  },
  {
    index: '04',
    slug: 'parque-de-diversao-e-playgrounds',
    route: '/servicos/parque-de-diversao-e-playgrounds',
    file: 'servicos/parque-de-diversao-e-playgrounds.html',
    selectValue: 'Parque de diversão e playgrounds',
    image: '/assets/servicos/parque-de-diversao-e-playgrounds.png',
    norms: [
      /NBR\s*16071/i,
      /NBR\s*15926/i,
    ],
  },
  {
    index: '05',
    slug: 'movimentacao-de-materiais-nr-11',
    route: '/servicos/movimentacao-de-materiais-nr-11',
    file: 'servicos/movimentacao-de-materiais-nr-11.html',
    selectValue: 'Movimentação de materiais NR 11',
    image: '/assets/servicos/movimentacao-de-materiais-nr-11.png',
    norms: [
      /NR[-\s]?11/i,
      /NBR\s*8400|ISO\s*4309|NBR\s*13541|NBR\s*15516/i,
    ],
  },
  {
    index: '06',
    slug: 'seguranca-de-maquinas-nr-12',
    route: '/servicos/seguranca-de-maquinas-nr-12',
    file: 'servicos/seguranca-de-maquinas-nr-12.html',
    selectValue: 'Segurança de máquinas NR 12',
    image: '/assets/servicos/seguranca-de-maquinas-nr-12.png',
    norms: [
      /NR[-\s]?12/i,
      /(?:NBR\s*)?ISO\s*12100/i,
      /NBR\s*14153|ISO\s*13849/i,
    ],
  },
  {
    index: '07',
    slug: 'caldeiras-e-vasos-de-pressao-nr-13',
    route: '/servicos/caldeiras-e-vasos-de-pressao-nr-13',
    file: 'servicos/caldeiras-e-vasos-de-pressao-nr-13.html',
    selectValue: 'Caldeiras e vasos de pressão NR 13',
    image: '/assets/servicos/caldeiras-e-vasos-de-pressao-nr-13.png',
    norms: [
      /NR[-\s]?13/i,
      /\bASME\b/i,
      /NBR\s*15417|NBR\s*12177|Profissional\s+Habilitado/i,
    ],
  },
  {
    index: '08',
    slug: 'andaimes-e-linha-de-vida',
    route: '/servicos/andaimes-e-linha-de-vida',
    file: 'servicos/andaimes-e-linha-de-vida.html',
    selectValue: 'Andaimes e linha de vida',
    image: '/assets/servicos/andaimes-e-linha-de-vida.png',
    norms: [
      /NR[-\s]?35/i,
      /NR[-\s]?18/i,
      /NBR\s*16325/i,
      /NBR\s*6494/i,
    ],
  },
  {
    index: '09',
    slug: 'estruturas-metalicas',
    route: '/servicos/estruturas-metalicas',
    file: 'servicos/estruturas-metalicas.html',
    selectValue: 'Estruturas metálicas',
    image: '/assets/servicos/estruturas-metalicas.png',
    norms: [
      /NBR\s*8800/i,
      /NBR\s*6123|NBR\s*14762|NBR\s*8681|AWS\s*D1\.1/i,
    ],
  },
  {
    index: '10',
    slug: 'elevadores-e-escadas-rolantes',
    route: '/servicos/elevadores-e-escadas-rolantes',
    file: 'servicos/elevadores-e-escadas-rolantes.html',
    selectValue: 'Elevadores e escadas rolantes',
    image: '/assets/servicos/elevadores-e-escadas-rolantes.png',
    norms: [
      /NBR\s*16858/i,
      /NBR\s*16083/i,
      /NBR\s*9050|NBR\s*NM\s*195|\bRIA\b/i,
    ],
  },
  {
    index: '11',
    slug: 'combate-a-incendio',
    route: '/servicos/combate-a-incendio',
    file: 'servicos/combate-a-incendio.html',
    selectValue: 'Combate a incêndio',
    image: '/assets/servicos/combate-a-incendio.png',
    norms: [
      /\bAVCB\b/i,
      /\bCBMERJ\b/i,
      /\bPT\b/,
      /\bPTS\b/,
      /\bPET\b/,
      /COSCIP|Decreto\s*(?:Estadual\s*)?(?:n[º°]?\s*)?42\/2018|NBR\s*13714|NBR\s*10897/i,
    ],
  },
  {
    index: '12',
    slug: 'perito-e-assistente-tecnico-judicial',
    route: '/servicos/perito-e-assistente-tecnico-judicial',
    file: 'servicos/perito-e-assistente-tecnico-judicial.html',
    selectValue: 'Perito e assistente técnico',
    image: '/assets/servicos/perito-e-assistente-tecnico-judicial.png',
    norms: [
      /\bCPC\b|13\.?105/i,
      /NBR\s*13752/i,
      /laudo|parecer|quesitos/i,
    ],
  },
];

export const ROUTES = [
  {
    kind: 'home',
    route: '/',
    file: 'index.html',
    canonical: `${SITE_URL}/`,
    hasForm: true,
    selectValue: '',
  },
  ...SERVICES.map((svc) => ({
    kind: 'service',
    route: svc.route,
    file: svc.file,
    canonical: `${SITE_URL}${svc.route}`,
    hasForm: true,
    selectValue: svc.selectValue,
    service: svc,
  })),
  {
    kind: 'privacy',
    route: '/politica-privacidade',
    file: 'politica-privacidade.html',
    canonical: `${SITE_URL}/politica-privacidade`,
    hasForm: false,
    selectValue: null,
  },
];

export const SELECT_OPTIONS = [
  ...SERVICES.map((s) => s.selectValue),
  'Outro',
];

export const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parsePngInfo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) {
    return { valid: false, reason: 'Buffer too small for PNG' };
  }
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return { valid: false, reason: 'Invalid PNG magic bytes' };
  }
  const ihdrType = buf.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR') {
    return { valid: false, reason: `Missing IHDR chunk (got ${ihdrType})` };
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0) {
    return { valid: false, reason: `Invalid PNG dimensions ${width}x${height}` };
  }
  return { valid: true, width, height };
}
