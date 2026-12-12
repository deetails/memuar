import { useState } from 'react'
import { ChevronDown } from '../Icons'
import { t } from '../../../../shared/i18n'
import { productName } from '../../../../shared/project'

/**
 * «Подробнее о маске»: what the mask is and is not, reused word for word by the settings section and the review
 * screen. The 152-ФЗ line is Russian only; every other locale gets the law-neutral sentence (its “anonymous” is a
 * negation, and it is the one mask string the forbidden-words test leaves out).
 */
export function MaskDetails() {
  const [open, setOpen] = useState(false)
  return (
    <div className="mask-details" data-open={open}>
      <button type="button" data-testid="mask-details-toggle" className="ghost-btn mask-details-toggle" aria-expanded={open}
        onClick={() => setOpen(o => !o)}>
        {t('More about the mask')}<ChevronDown size={13} aria-hidden="true" className={open ? 'mask-details-chevron' : ''} />
      </button>
      {open && <div data-testid="mask-details-body" className="mask-details-body">
        <p>{t('The mask replaces names, companies and contacts with codes before you yourself send the text to an AI service; the table stays on this computer. This is pseudonymization: the codes are reversible, and the text remains personal data.')}</p>
        <ul>
          <li>{t('The mask does not replace the participants’ consent to recording the meeting and to sharing its text with AI services; the user is responsible for that.')}</li>
          <li>{t('The search is automatic and may miss a name or a recognizable detail — check the text before sending.')}</li>
          <li>{t('If the code table leaks, the names are revealed.')}</li>
          <li>{t('{app} sends nothing itself.', { app: productName })}</li>
          <li>{t('The mask does not make the text anonymous data under data protection law and is not a legal basis for sharing it.')}</li>
        </ul>
      </div>}
    </div>
  )
}
