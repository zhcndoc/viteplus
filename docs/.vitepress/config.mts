import { resolve } from 'node:path';

import type { VoidZeroThemeConfig } from '@voidzero-dev/vitepress-theme';
import { extendConfig } from '@voidzero-dev/vitepress-theme/config';
import type { HeadConfig } from 'vitepress';
import { defineConfig } from 'vitepress';
import { groupIconMdPlugin, groupIconVitePlugin } from 'vitepress-plugin-group-icons';
import llmstxt from 'vitepress-plugin-llms';
import { withMermaid } from 'vitepress-plugin-mermaid';

import { resolveDocsSiteOrigin } from './site-origin.ts';

// Non-production deploys (the main preview, PR staging) serve their own
// copies of the install scripts and llms dumps, so the https://vite.plus
// installer shortcuts and absolute site URLs must point at the deploy's
// origin instead of production. The deploy workflows set DOCS_SITE_ORIGIN via
// the build-docs composite action; markdown content is rewritten through
// markdown-it below, and Vue components read the __DOCS_*__ define constants.
const siteOrigin = resolveDocsSiteOrigin();
const docsOrigin = siteOrigin || 'https://viteplus.dev';
const installShUrl = siteOrigin ? `${siteOrigin}/install.sh` : 'https://vite.plus';
const installPs1Url = siteOrigin ? `${siteOrigin}/install.ps1` : 'https://vite.plus/ps1';

function rewriteInstallUrls(text: string): string {
  if (!siteOrigin) {
    return text;
  }
  return text
    .replaceAll('https://vite.plus/ps1', installPs1Url)
    .replaceAll('https://vite.plus', installShUrl);
}

const guideSidebar = [
  {
    text: '入门',
    items: [
      { text: '开始使用', link: '/guide/' },
      { text: '全局 CLI', link: '/guide/global-cli' },
      { text: '项目本地 CLI', link: '/guide/local-cli' },
      { text: '为什么选择 Vite+', link: '/guide/why' },
    ],
  },
  {
    text: '设置项目',
    items: [
      { text: '创建项目', link: '/guide/create' },
      {
        text: '迁移到 Vite+',
        link: '/guide/migrate',
        items: [
          { text: '迁移规则', link: '/guide/migrate-rules' },
          { text: '从 Jest 迁移', link: '/guide/migrate-jest' },
          { text: '升级至 Vitest 5', link: '/guide/vitest-v5' },
        ],
      },
      { text: '更新 Vite+', link: '/guide/upgrade-project' },
    ],
  },
  {
    text: '项目工具链',
    items: [
      {
        text: '检查',
        link: '/guide/check',
        items: [
          { text: '代码检查', link: '/guide/lint' },
          { text: '格式化', link: '/guide/fmt' },
        ],
      },
      { text: '测试', link: '/guide/test' },
      { text: '开发', link: '/guide/dev' },
      { text: '构建', link: '/guide/build' },
      { text: '打包', link: '/guide/pack' },
      {
        text: '运行',
        link: '/guide/run',
      },
      {
        text: '任务缓存',
        link: '/guide/cache',
        items: [
          { text: '自动数据跟踪', link: '/guide/automatic-data-tracking' },
          { text: '远程缓存', link: '/guide/remote-caching' },
          { text: 'GitHub Actions 缓存', link: '/guide/github-actions-cache' },
        ],
      },
      {
        text: '运行二进制文件',
        items: [
          { text: '概览', link: '/guide/vpx' },
          { text: 'vp dlx', link: '/guide/package-management/dlx' },
        ],
      },
      { text: '提交钩子', link: '/guide/commit-hooks' },
      { text: '多包仓库指南', link: '/guide/monorepo' },
    ],
  },
  {
    text: '包管理',
    items: [
      { text: '概览', link: '/guide/package-management/' },
      { text: '包管理器选择', link: '/guide/package-management/package-manager-selection' },
      { text: '全局软件包', link: '/guide/package-management/global-packages' },
      {
        text: '核心命令',
        items: [
          { text: 'install', link: '/guide/package-management/install' },
          { text: 'add', link: '/guide/package-management/add' },
          { text: 'remove', link: '/guide/package-management/remove' },
          { text: 'update', link: '/guide/package-management/update' },
          { text: 'dedupe', link: '/guide/package-management/dedupe' },
          { text: 'outdated', link: '/guide/package-management/outdated' },
          { text: 'list', link: '/guide/package-management/list' },
          { text: 'why', link: '/guide/package-management/why' },
          { text: 'info', link: '/guide/package-management/info' },
          { text: 'link', link: '/guide/package-management/link' },
          { text: 'unlink', link: '/guide/package-management/unlink' },
          { text: 'rebuild', link: '/guide/package-management/rebuild' },
          { text: 'dlx', link: '/guide/package-management/dlx' },
        ],
      },
      {
        text: '转发命令',
        collapsed: true,
        items: [
          {
            text: '安装与清理',
            items: [
              { text: 'pm ci', link: '/guide/package-management/ci' },
              { text: 'pm prune', link: '/guide/package-management/prune' },
            ],
          },
          {
            text: '查看与诊断',
            items: [
              { text: 'pm licenses', link: '/guide/package-management/licenses' },
              { text: 'pm search', link: '/guide/package-management/search' },
              { text: 'pm audit', link: '/guide/package-management/audit' },
              { text: 'pm fund', link: '/guide/package-management/fund' },
              { text: 'pm ping', link: '/guide/package-management/ping' },
            ],
          },
          {
            text: '本地开发',
            items: [
              { text: 'pm approve-builds', link: '/guide/package-management/approve-builds' },
              { text: 'pm patch', link: '/guide/package-management/patch' },
              { text: 'pm patch-commit', link: '/guide/package-management/patch-commit' },
            ],
          },
          {
            text: '发布',
            items: [
              { text: 'pm pack', link: '/guide/package-management/pack' },
              { text: 'pm version', link: '/guide/package-management/version' },
              { text: 'pm publish', link: '/guide/package-management/publish' },
              { text: 'pm stage', link: '/guide/package-management/stage' },
              { text: 'pm dist-tag', link: '/guide/package-management/dist-tag' },
              { text: 'pm deprecate', link: '/guide/package-management/deprecate' },
            ],
          },
          {
            text: 'Registry 与账户',
            items: [
              { text: 'pm login', link: '/guide/package-management/login' },
              { text: 'pm logout', link: '/guide/package-management/logout' },
              { text: 'pm whoami', link: '/guide/package-management/whoami' },
              { text: 'pm token', link: '/guide/package-management/token' },
              { text: 'pm owner', link: '/guide/package-management/owner' },
              { text: 'pm team', link: '/guide/package-management/team' },
            ],
          },
          {
            text: '配置与维护',
            items: [
              { text: 'pm config', link: '/guide/package-management/config' },
              { text: 'pm pkg', link: '/guide/package-management/pkg' },
              { text: 'pm cache', link: '/guide/package-management/cache' },
            ],
          },
        ],
      },
    ],
  },
  {
    text: '全局 CLI',
    items: [
      { text: 'Homebrew', link: '/guide/homebrew' },
      { text: '环境', link: '/guide/env' },
      { text: '升级 Vite+', link: '/guide/upgrade' },
      { text: '移除 Vite+', link: '/guide/implode' },
    ],
  },
  {
    text: '工作流',
    items: [
      { text: 'IDE 集成', link: '/guide/ide-integration' },
      { text: 'CI', link: '/guide/ci' },
      { text: 'Docker', link: '/guide/docker' },
    ],
  },
  {
    text: '参考',
    items: [
      { text: '故障排查', link: '/guide/troubleshooting' },
      { text: 'TLS 和 CA 证书', link: '/guide/tls' },
    ],
  },
];

export default extendConfig(
  withMermaid(
    defineConfig({
      lang: 'zh-CN',
      title: 'Vite+ 中文文档',
      // titleTemplate: ':title - Vite+ 中文文档',
      description: 'Web 的统一工具链，用一个工具管理运行时、包管理器和前端技术栈。',
      cleanUrls: true,
      head: [
        ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
        [
          'link',
          {
            rel: 'preconnect',
            href: 'https://fonts.gstatic.com',
            crossorigin: 'true',
          },
        ],
        ['meta', { name: 'theme-color', content: '#7474FB' }],
        ['meta', { property: 'og:type', content: 'website' }],
        ['meta', { property: 'og:site_name', content: 'Vite+ 中文文档' }],
        ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
        ['meta', { name: 'twitter:site', content: '@voidzerodev' }],
        ['script', { src: 'https://www.zhcndoc.com/js/common.js', defer: '' }],
      ],
      vite: {
        define: {
          __DOCS_ORIGIN__: JSON.stringify(docsOrigin),
          __DOCS_INSTALL_SH_URL__: JSON.stringify(installShUrl),
          __DOCS_INSTALL_PS1_URL__: JSON.stringify(installPs1Url),
        },
        optimizeDeps: {
          include: ['mermaid > @braintree/sanitize-url'],
        },
        resolve: {
          alias: [
            { find: '@local-assets', replacement: resolve(import.meta.dirname, 'theme/assets') },
            { find: '@layouts', replacement: resolve(import.meta.dirname, 'theme/layouts') },
            // dayjs ships CJS by default; redirect to its ESM build so
            // mermaid (imported via vitepress-plugin-mermaid) works in dev
            { find: /^dayjs$/, replacement: 'dayjs/esm' },
          ],
        },
        plugins: [
          groupIconVitePlugin({
            customIcon: {
              tsdown: 'https://tsdown.dev/tsdown.svg',
            },
          }),
          llmstxt({
            ignoreFiles: ['team.md'],
            description: 'The Unified Toolchain for the Web',
            details: '',
          }),
        ],
      },
      themeConfig: {
        variant: 'viteplus' as VoidZeroThemeConfig['variant'],
        nav: [
          {
            text: '指南',
            link: '/guide/',
            activeMatch: '^/guide/',
          },
          {
            text: '配置',
            link: '/config/',
            activeMatch: '^/config/',
          },
          {
            text: '资源',
            items: [
              { text: '团队', link: '/team' },
              { text: 'GitHub', link: 'https://github.com/voidzero-dev/vite-plus' },
              { text: '版本发布', link: 'https://github.com/voidzero-dev/vite-plus/releases' },
              {
                text: 'Vite+ 1.0 公告',
                link: 'https://voidzero.dev/posts/announcing-vite-plus-1-0',
              },
              {
                text: '贡献指南',
                link: 'https://github.com/voidzero-dev/vite-plus/blob/main/CONTRIBUTING.md',
              },
            ],
          },
          {
            text: '中文文档',
            link: 'https://www.zhcndoc.com',
            target: '_blank',
          },
        ],
        sidebar: {
          '/guide/': guideSidebar,
          '/config/': [
            {
              text: '配置',
              items: [
                { text: '配置 Vite+', link: '/config/' },
                { text: '创建', link: '/config/create' },
                { text: '运行', link: '/config/run' },
                { text: '格式化', link: '/config/fmt' },
                { text: '代码检查', link: '/config/lint' },
                { text: '检查', link: '/config/check' },
                { text: '测试', link: '/config/test' },
                { text: '构建', link: '/config/build' },
                { text: '打包', link: '/config/pack' },
                { text: '暂存检查', link: '/config/staged' },
              ],
            },
          ],
        },
        socialLinks: [
          { icon: 'github', link: 'https://github.com/voidzero-dev/vite-plus' },
          { icon: 'x', link: 'https://x.com/voidzerodev' },
          { icon: 'discord', link: 'https://discord.gg/cC6TEVFKSx' },
          { icon: 'bluesky', link: 'https://bsky.app/profile/voidzero.dev' },
        ],
        outline: {
          level: [2, 3],
          label: '本页内容',
        },
        sidebarMenuLabel: '目录',
        returnToTopLabel: '返回顶部',
        langMenuLabel: '切换语言',
        skipToContentLabel: '跳转到正文',
        darkModeSwitchLabel: '外观',
        lightModeSwitchTitle: '切换到浅色主题',
        darkModeSwitchTitle: '切换到深色主题',
        docFooter: {
          prev: '上一页',
          next: '下一页',
        },
        search: {
          provider: 'local',
          options: {
            translations: {
              button: {
                buttonText: '搜索',
                buttonAriaLabel: '搜索',
              },
              modal: {
                displayDetails: '显示详细列表',
                resetButtonTitle: '重置搜索',
                backButtonTitle: '关闭搜索',
                noResultsText: '未找到结果：',
                footer: {
                  selectText: '选择',
                  selectKeyAriaLabel: '回车',
                  navigateText: '导航',
                  navigateUpKeyAriaLabel: '向上箭头',
                  navigateDownKeyAriaLabel: '向下箭头',
                  closeText: '关闭',
                  closeKeyAriaLabel: 'Esc',
                },
              },
            },
          },
        },

        footer: {
          copyright: `© ${new Date().getFullYear()} VoidZero Inc. and Vite+ contributors.`,
          nav: [
            {
              title: '公司',
              items: [
                { text: 'VoidZero', link: 'https://voidzero.dev' },
                { text: 'Vite', link: 'https://vite.dev' },
                { text: 'Vitest', link: 'https://vitest.dev' },
                { text: 'Rolldown', link: 'https://rolldown.rs' },
                { text: 'Oxc', link: 'https://oxc.rs' },
              ],
            },
          ],
          social: [
            { icon: 'github', link: 'https://github.com/voidzero-dev/vite-plus' },
            { icon: 'x', link: 'https://x.com/voidzerodev' },
            { icon: 'discord', link: 'https://discord.gg/cC6TEVFKSx' },
            { icon: 'bluesky', link: 'https://bsky.app/profile/voidzero.dev' },
          ],
        },
      },
      transformHead({ page, pageData: { frontmatter } }): Array<HeadConfig> {
        const url = 'https://viteplus.zhcndoc.com/' + page.replace(/\.md$/, '').replace(/index$/, '');
        const title = typeof frontmatter.title === 'string' ? frontmatter.title : 'Vite+ 中文文档';
        const description =
          typeof frontmatter.description === 'string'
            ? frontmatter.description
            : 'Web 的统一工具链，用一个工具管理运行时、包管理器和前端技术栈。';
        return [
          ['meta', { property: 'og:title', content: title }],
          [
            'meta',
            {
              property: 'og:image',
              content: `https://viteplus.zhcndoc.com/${frontmatter.cover ?? 'og.jpg'}`,
            },
          ],
          ['meta', { property: 'og:url', content: url }],
          ['meta', { property: 'og:description', content: description }],
          ['link', { rel: 'canonical', href: url }],
        ];
      },
      markdown: {
        config(md) {
          md.use(groupIconMdPlugin);
          if (siteOrigin) {
            md.core.ruler.push('rewrite-install-urls', (state) => {
              const walk = (tokens: typeof state.tokens) => {
                for (const token of tokens) {
                  if (
                    token.type === 'fence' ||
                    token.type === 'code_inline' ||
                    token.type === 'text'
                  ) {
                    token.content = rewriteInstallUrls(token.content);
                  }
                  if (token.type === 'link_open') {
                    const href = token.attrGet('href');
                    if (href) {
                      token.attrSet('href', rewriteInstallUrls(href));
                    }
                  }
                  if (token.children) {
                    walk(token.children);
                  }
                }
              };
              walk(state.tokens);
            });
          }
        },
      },
    }),
  ),
);
