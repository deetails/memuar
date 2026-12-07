import { useEffect, useRef, useState } from 'react'
import { Modal } from './Modal'
import { t } from '../../../shared/i18n'
import { tourCards } from '../../../shared/tour'

/**
 * The product tour: a few short cards about what Molva does. Shown once after the first run, over the workspace,
 * and again from the menu. Skip and Done close it; the last card says Done instead of Next.
 */
export function Tour({ onClose }: { onClose(): void }) {
  const cards = tourCards()
  const [i, setI] = useState(0)
  const last = i + 1 >= cards.length
  const card = cards[i]
  const next = useRef<HTMLButtonElement>(null)
  useEffect(() => { next.current?.focus() }, [i])
  const onNext = () => { if (last) onClose(); else setI(i + 1) }
  return <Modal testId="product-tour" title={t(card.title)} description={t(card.text)} onCancel={onClose}>
    <div className="tour">
      <div className="tour-steps" data-testid="tour-steps">
        {cards.map((_, k) => <span key={k} data-done={k <= i} />)}
      </div>
      <div className="tour-actions">
        <button data-testid="tour-skip" className="text-action no-drag" onClick={onClose}>{t('Skip')}</button>
        <button ref={next} data-testid="tour-next" className="ob-button primary no-drag" onClick={onNext}>{last ? t('Done') : t('Next')}</button>
      </div>
    </div>
  </Modal>
}
