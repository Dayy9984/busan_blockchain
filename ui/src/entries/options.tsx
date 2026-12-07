import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { OptionsApp } from '@/ui/side-panel-app'
import '@/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OptionsApp />
  </StrictMode>,
)
