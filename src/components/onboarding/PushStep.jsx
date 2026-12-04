import { useEffect } from 'react'
import Button from '../shared/Button'
import { LogoMark } from '../shared/Logo'
import { logAsk, noteAsked, turnOnPush } from '../../lib/pushAsk'

// Onboarding: what notifications are for, shown before the phone's own
// question. "Not now" leaves that question unused, so it can be asked later.
export default function PushStep({ t, parish, push, onDone }) {
  useEffect(() => { noteAsked('onboarding'); logAsk('onboarding', 'shown') }, [])
  async function turnOn() { await turnOnPush(push.subscribe, 'onboarding'); onDone() }
  function notNow() { logAsk('onboarding', 'no'); onDone() }

  return (
    <div className="flex flex-col items-center text-center gap-6">
      <div className="w-full">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">{t('auth:onb.push_example', 'Example')}</p>
        <div className="w-full bg-white rounded-2xl shadow-lg border border-gray-100 p-4 flex items-start gap-3 text-left">
          <LogoMark className="w-10 h-10 rounded-xl flex-shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-navy">{t('auth:onb.push_example_title', 'From your parish')}</p>
            <p className="text-sm text-gray-700">{t('auth:onb.push_example_body', "Sunday's 10:30 Mass is moved to the parish hall.")}</p>
          </div>
        </div>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-navy">
          {parish ? t('auth:onb.push_h1_parish', 'Hear from {{name}}', { name: parish.name }) : t('auth:onb.push_h1', "Don't miss what matters")}
        </h1>
        <p className="text-gray-600 mt-2 text-sm leading-relaxed">
          {t('auth:onb.push_why', 'Mass changes, parish news, event reminders and replies to you. Parish news stays quiet between 9pm and 8am, and you choose what you get in Settings.')}
        </p>
      </div>
      <div className="w-full flex flex-col gap-1">
        <Button variant="gold" fullWidth className="min-h-[52px] text-base font-semibold" disabled={push.isLoading} onClick={turnOn}>
          {t('auth:onb.push_turn_on', 'Turn on notifications')}
        </Button>
        <button type="button" onClick={notNow} disabled={push.isLoading} className="text-sm text-gray-600 min-h-[44px]">
          {t('auth:onb.push_no', 'Not now')}
        </button>
      </div>
    </div>
  )
}
