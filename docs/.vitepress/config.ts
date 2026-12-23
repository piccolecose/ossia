import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'ossia',
  description: 'A/B test React components in Next.js with your own database.',
  cleanUrls: true,
  head: [['link', { rel: 'icon', href: '/logo.svg' }]],
  themeConfig: {
    logo: '/logo.svg',
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/piccolecose/ossia' }],
    sidebar: [
      {
        text: 'Guides',
        items: [
          { text: 'How it works', link: '/' },
          { text: 'Getting started', link: '/getting-started' },
          { text: 'Your first test', link: '/first-test' },
          { text: 'Production', link: '/production' },
          { text: 'Components', link: '/components' },
          { text: 'Goals', link: '/goals' },
          { text: 'Reading results', link: '/results' },
          { text: 'Privacy', link: '/privacy' },
          { text: 'Databases', link: '/databases' },
          { text: 'Fixing problems', link: '/troubleshooting' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Commands', link: '/cli' },
          { text: 'Configuration', link: '/configuration' },
          { text: 'Server API', link: '/api' },
          { text: 'Design notes', link: '/design' },
        ],
      },
    ],
  },
})
