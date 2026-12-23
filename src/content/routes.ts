/**
 * Every page that has its own link. Used by the app (address bar, Back button, tab title) and
 * by the build (vite.config.ts), which writes one HTML file per page with its own search and
 * link-preview text. Keep `public/sitemap.xml` in step. Changing a path breaks shared links.
 */
export interface Route {
  /** Panel id opened by this link. */
  id: 'about' | 'projects' | 'skills' | 'experience' | 'certificates' | 'overview' | 'resume' | 'contact';
  path: string;
  title: string;
  description: string;
}

export const SITE = 'https://www.kavyawani.indevs.in';
export const HOME_TITLE = 'Kavya Wani — Aspiring Data Scientist | Portfolio';

export const ROUTES: Route[] = [
  {
    id: 'overview',
    path: '/portfolio',
    title: 'Kavya Wani — Full Portfolio on One Page',
    description: 'Projects, skills, experience, education and certificates of Kavya Wani, aspiring Data Scientist in Mumbai, India, on one page.',
  },
  {
    id: 'about',
    path: '/about',
    title: 'About Me — Kavya Wani',
    description: 'Kavya Wani is an aspiring Data Scientist in Mumbai, India, with a background in full-stack development, data analytics and AI-driven development.',
  },
  {
    id: 'projects',
    path: '/projects',
    title: 'Projects — Kavya Wani',
    description: 'Projects by Kavya Wani: an interactive 3D portfolio, the Vibe Analysis e-commerce dashboard, the OppHub scholarship and opportunity aggregator, and more.',
  },
  {
    id: 'skills',
    path: '/skills',
    title: 'Skills & Technologies — Kavya Wani',
    description: 'Skills of Kavya Wani: programming and web development, databases, data analytics and business intelligence, and AI-driven development.',
  },
  {
    id: 'experience',
    path: '/experience',
    title: 'Experience & Education — Kavya Wani',
    description: 'Kavya Wani: Junior Analyst – AI Automation at Prophetic Business Solutions, and BCA graduate of K P B Hinduja College of Commerce.',
  },
  {
    id: 'certificates',
    path: '/certificates',
    title: 'Certificates — Kavya Wani',
    description: 'Certificates earned by Kavya Wani in data literacy, AI, prompt engineering, cyber security, Microsoft Excel and web development.',
  },
  {
    id: 'resume',
    path: '/resume',
    title: 'Resume — Kavya Wani',
    description: 'View or download the one-page resume of Kavya Wani, aspiring Data Scientist in Mumbai, India.',
  },
  {
    id: 'contact',
    path: '/contact',
    title: 'Contact — Kavya Wani',
    description: 'Get in touch with Kavya Wani, aspiring Data Scientist in Mumbai, India: email, phone, LinkedIn and GitHub.',
  },
];

/** The page for an address, ignoring case and a trailing slash. */
export function routeForPath(pathname: string) {
  const p = pathname.toLowerCase().replace(/(\/index)?(\.html)?\/*$/, '') || '/';
  return ROUTES.find((r) => r.path === p) ?? null;
}
