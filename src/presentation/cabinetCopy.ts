import { changeLocale, getLocale, translate } from '../services/localization';
import type { CabinetCopy } from '../ui/cabinet/cabinetModel';

export function toggleCabinetLocale(): void {
  void changeLocale(getLocale() === 'zh-CN' ? 'en-US' : 'zh-CN')
    .catch((error: unknown) => console.error(error));
}

export function text(key: string, values?: Record<string, string | number>): string {
  return translate(`game:slot.${key}`, values);
}

export function cabinetCopy(): CabinetCopy {
  return {
    title: translate('game:metadata.title'),
    cashOutAction: translate('game:cashout.action'),
    cashOutTitle: translate('game:cashout.title'),
    cashOutConfirm: translate('game:cashout.confirm'),
    cashOutCancel: translate('game:cashout.cancel'),
    balance: text('balance'), stake: text('stake'),
    spin: text('spin'), newGame: text('newGame'), continueGame: text('continue'),
    soundOn: text('soundOn'), soundOff: text('soundOff'), rules: text('rules'),
    closeRules: text('closeRules'), emptyTitle: text('empty'), language: text('language'), pause: text('pause'),
    settings: text('settings'), reserve: text('reserve'), insert: text('insert'), hold: text('hold'),
  };
}
