import { mount } from 'svelte'
import '@fontsource-variable/inter'
import 'remixicon/fonts/remixicon.css'
import './style.css'
import App from './App.svelte'
mount(App, { target: document.querySelector('#app') })
