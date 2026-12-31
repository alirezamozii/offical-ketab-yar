import configPromise from '@/payload.config'
import '@/app/globals.css'
import '@payloadcms/next/css'
import '@/payload/admin-design-system.css'
import '@/payload/custom.css'
import { RootLayout, handleServerFunctions } from '@payloadcms/next/layouts'
import { AdminThemeSync } from '@/payload/components/AdminThemeSync'
import { importMap } from './importMap'

const serverFunction = async function (args: any) {
  'use server'
  return handleServerFunctions({
    ...args,
    config: configPromise,
    importMap,
  })
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RootLayout
      config={configPromise}
      importMap={importMap}
      serverFunction={serverFunction}
      htmlProps={{ lang: 'fa', dir: 'rtl', suppressHydrationWarning: true }}
    >
      <AdminThemeSync />
      {children}
    </RootLayout>
  )
}
