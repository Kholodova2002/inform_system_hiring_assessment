import DefaultTheme from 'vitepress/theme'
import {inBrowser} from 'vitepress'
import {h} from 'vue'
import ServerDataNotice from '../components/ServerDataNotice.vue'
import {loadServerData} from '../lib/server-data-client.js'
import './navbar.css'
export default {
  ...DefaultTheme,
  Layout(){return h(DefaultTheme.Layout,null,{'layout-top':()=>h(ServerDataNotice)})},
  enhanceApp(ctx){
    DefaultTheme.enhanceApp?.(ctx)
    if(inBrowser)loadServerData()
  }
}
