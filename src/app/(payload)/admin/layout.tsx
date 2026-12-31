import configPromise from '@/payload.config'
import '@/app/globals.css'
import '@payloadcms/next/css'
import '@/payload/admin-design-system.css'
import '@/payload/custom.css'
import { RootLayout, handleServerFunctions } from '@payloadcms/next/layouts'
import Script from 'next/script'
import { importMap } from './importMap'

const serverFunction = async function (args: any) {
  'use server'
  return handleServerFunctions({
    ...args,
    config: configPromise,
    importMap,
  })
}

const ADMIN_THEME_SYNC_SCRIPT = `(function(){try{var t=localStorage.getItem('theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var el=document.documentElement;el.classList.toggle('dark',d);el.setAttribute('data-theme',d?'dark':'light');new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var a=ms[i].attributeName;if(a==='class'){var cd=el.classList.contains('dark');if(el.getAttribute('data-theme')!==(cd?'dark':'light'))el.setAttribute('data-theme',cd?'dark':'light');}else if(a==='data-theme'){var dd=el.getAttribute('data-theme')==='dark';if(el.classList.contains('dark')!==dd)el.classList.toggle('dark',dd);}}}).observe(el,{attributes:true,attributeFilter:['class','data-theme']});}catch(e){}})();`

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RootLayout
      config={configPromise}
      importMap={importMap}
      serverFunction={serverFunction}
      htmlProps={{ lang: 'fa', dir: 'rtl', suppressHydrationWarning: true }}
    >
      <Script id="admin-theme-sync" strategy="beforeInteractive">
        {ADMIN_THEME_SYNC_SCRIPT}
      </Script>
      {children}
    </RootLayout>
  )
}
