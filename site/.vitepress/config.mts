
import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'ru-RU',

  title: 'Оценка количества наймов',
  description: 'ООО «ПроТех Инжиниринг»',

  themeConfig: {
    siteTitle: 'Оценка количества наймов',

    nav: [],

    sidebar: [
      {
        text: 'ООО «ПроТех Инжиниринг»',
        items: [
          {
            text: 'Главная',
            link: '/'
          },
          {
            text: 'План найма',
            link: '/plan-naima'
          },
          {
            text: 'Когда начинать подбор',
            link: '/recruitment-start'
          },
          {
            text: 'Показатели найма',
            link: '/hiring-metrics'
          },
          {
            text: 'Воронка и данные',
            link: '/recruitment-funnel'
          },
          {
            text: 'Справочники',
            link: '/reference-books'
          }
        ]
      }
    ],

    outline: false,

    socialLinks: []
  }
})
