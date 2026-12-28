import { useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { t } from './preferences'

export function IsbnScanner({ finish }: { finish: (isbn?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const done = useRef(finish)
  done.current = finish
  useLayoutEffect(() => {
    const modal = dialog.current!
    const preview = video.current!
    modal.showModal()
    let stopped = false
    let stream: MediaStream | undefined
    let timer: number | undefined
    function stop() {
      stopped = true
      window.clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
      preview.srcObject = null
    }
    function failed(reason?: unknown) {
      if (stopped) return
      stop()
      setError(
        reason instanceof DOMException && reason.name === 'NotAllowedError'
          ? t(
              'Allow camera access in app settings to scan, or enter the ISBN manually.',
              'اسمح باستخدام الكاميرا في إعدادات التطبيق أو أدخل رقم الكتاب يدويًا.'
            )
          : t(
              'Camera unavailable. Close other camera apps or enter the ISBN manually.',
              'الكاميرا غير متاحة. أغلق تطبيقات الكاميرا الأخرى أو أدخل رقم الكتاب يدويًا.'
            )
      )
    }
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      })
      if (stopped) return stop()
      stream.getVideoTracks()[0].onended = failed
      preview.srcObject = stream
      const [, { BrowserMultiFormatReader, DecodeHintType, BarcodeFormat }] = await Promise.all([
        preview.play(),
        import('@zxing/library')
      ])
      if (stopped) return
      const reader = new BrowserMultiFormatReader(
        new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]])
      )
      setReady(true)
      timer = window.setInterval(() => {
        if (preview.readyState < 2 || stopped || !modal.open) return
        let isbn: string
        try {
          // The EAN-13 decoder verifies the check digit before returning.
          isbn = reader.decode(preview).getText()
        } catch {
          return
        }
        if (!/^97[89]\d{10}$/.test(isbn)) return
        stop()
        done.current(isbn)
      }, 160)
    }
    const hide = () => {
      if (document.hidden) modal.close()
    }
    document.addEventListener('visibilitychange', hide)
    void start().catch(failed)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className="isbn-camera"
      aria-labelledby="isbn-heading"
      onClose={() => finish()}
    >
      <header>
        <h2 id="isbn-heading">{t('Scan ISBN')}</h2>
        <button type="button" aria-label={t('Close')} onClick={() => finish()}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="isbn-preview">
        <video ref={video} muted playsInline aria-hidden="true" />
        {!error && <div className="isbn-guide" />}
      </div>
      <p role="status">
        {error ||
          (ready
            ? t(
                'Center the barcode in the frame. The ISBN fills in automatically.',
                'ضع الباركود وسط الإطار ليُملأ رقم الكتاب تلقائيًا.'
              )
            : t('Starting camera…', 'جارٍ تشغيل الكاميرا…'))}
      </p>
      <button type="button" onClick={() => finish()}>
        {t('Enter manually', 'إدخال يدوي')}
      </button>
    </dialog>
  )
}
