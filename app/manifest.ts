import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RollerKluster Creator Ecosystem',
    short_name: 'RollerKluster',
    description: 'Creator campaign invites, submissions, and performance tracking.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#7457E6',
    icons: [
      { src: '/brand/rk-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/rk-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/rk-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/brand/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
