import Decimal from 'decimal.js';
import {
  CalculateScheduleDto, CalculationStrategy, InstalmentMethod, QuotePeriod,
  RepaymentFrequency, RoundingMode,
} from './schedule.dto';

export type ScheduleLine = {
  instalmentNumber: number; dueDate: string; openingPrincipal: string;
  principal: string; interest: string; payment: string; closingPrincipal: string;
  balloon: string;
};

export type ScheduleResult = {
  formulaVersion: string; periodicRate: string; totalPrincipal: string;
  totalInterest: string; totalPayment: string; balloonAmount: string;
  instalments: ScheduleLine[];
  traceLinks: Array<{ relationType: string; targetType: string; targetId: string; targetVersion?: string }>;
};

const quotePeriods = { [QuotePeriod.DAILY]: 365, [QuotePeriod.MONTHLY]: 12, [QuotePeriod.ANNUAL]: 1 };
const paymentPeriods = {
  [RepaymentFrequency.DAILY]: 365, [RepaymentFrequency.WEEKLY]: 52,
  [RepaymentFrequency.FORTNIGHTLY]: 26, [RepaymentFrequency.MONTHLY]: 12,
  [RepaymentFrequency.QUARTERLY]: 4,
};
const rounding = {
  [RoundingMode.HALF_UP]: Decimal.ROUND_HALF_UP,
  [RoundingMode.HALF_EVEN]: Decimal.ROUND_HALF_EVEN,
  [RoundingMode.DOWN]: Decimal.ROUND_DOWN,
  [RoundingMode.UP]: Decimal.ROUND_UP,
};

export class ScheduleEngine {
  calculate(input: CalculateScheduleDto): ScheduleResult {
    if (input.dayCountConvention !== 'FIXED_PERIODIC') {
      throw new Error('HPA_TERM_V1 supports only the explicit FIXED_PERIODIC day-count convention');
    }
    Decimal.set({ precision: Math.max(28, input.calculationScale + 12), rounding: rounding[input.roundingMode] });
    const principal = this.positive(input.financedAmount, 'financedAmount');
    const balloon = new Decimal(input.balloonAmount || 0);
    if (balloon.isNegative() || balloon.greaterThan(principal)) throw new Error('balloonAmount must be between zero and financedAmount');
    const quotedRate = new Decimal(input.quotedRate);
    if (quotedRate.isNegative()) throw new Error('quotedRate cannot be negative');
    if (input.strategy === CalculationStrategy.ZERO_INTEREST && !quotedRate.isZero()) {
      throw new Error('ZERO_INTEREST requires a zero quotedRate');
    }
    const periodicRate = quotedRate.div(100).mul(quotePeriods[input.quotePeriod]).div(paymentPeriods[input.repaymentFrequency]);
    const money = (value: Decimal) => value.toDecimalPlaces(input.currencyScale, rounding[input.roundingMode]);
    const precise = (value: Decimal) => value.toDecimalPlaces(input.calculationScale, rounding[input.roundingMode]);
    const amortisingPrincipal = principal.minus(balloon);
    const lines: ScheduleLine[] = [];
    let outstanding = principal;
    let dueDate = this.parseDate(input.firstDueDate);
    let equalPayment = new Decimal(0);
    let flatInterest = new Decimal(0);
    if (input.strategy === CalculationStrategy.FLAT) {
      flatInterest = principal.mul(periodicRate).mul(input.termCount);
      equalPayment = amortisingPrincipal.plus(flatInterest).div(input.termCount);
    } else if (input.strategy === CalculationStrategy.ZERO_INTEREST) {
      equalPayment = amortisingPrincipal.div(input.termCount);
    } else if (input.instalmentMethod === InstalmentMethod.EQUAL_INSTALMENT) {
      equalPayment = periodicRate.isZero()
        ? amortisingPrincipal.div(input.termCount)
        : principal.minus(balloon.div(new Decimal(1).plus(periodicRate).pow(input.termCount)))
          .mul(periodicRate).div(new Decimal(1).minus(new Decimal(1).plus(periodicRate).pow(-input.termCount)));
    }
    for (let index = 1; index <= input.termCount; index += 1) {
      const opening = outstanding;
      let interest: Decimal;
      let principalDue: Decimal;
      if (input.strategy === CalculationStrategy.FLAT) {
        interest = flatInterest.div(input.termCount);
        principalDue = amortisingPrincipal.div(input.termCount);
      } else if (input.strategy === CalculationStrategy.ZERO_INTEREST) {
        interest = new Decimal(0);
        principalDue = amortisingPrincipal.div(input.termCount);
      } else {
        interest = outstanding.mul(periodicRate);
        principalDue = input.instalmentMethod === InstalmentMethod.EQUAL_PRINCIPAL
          ? amortisingPrincipal.div(input.termCount)
          : equalPayment.minus(interest);
      }
      let roundedPrincipal = money(principalDue);
      const roundedInterest = money(interest);
      const balloonDue = index === input.termCount ? balloon : new Decimal(0);
      if (index === input.termCount) roundedPrincipal = money(outstanding.minus(balloonDue));
      const closing = money(outstanding.minus(roundedPrincipal).minus(balloonDue));
      const payment = money(roundedPrincipal.plus(roundedInterest).plus(balloonDue));
      lines.push({
        instalmentNumber: index, dueDate: this.formatDate(dueDate), openingPrincipal: money(opening).toFixed(input.currencyScale),
        principal: roundedPrincipal.toFixed(input.currencyScale), interest: roundedInterest.toFixed(input.currencyScale),
        payment: payment.toFixed(input.currencyScale), closingPrincipal: closing.toFixed(input.currencyScale),
        balloon: money(balloonDue).toFixed(input.currencyScale),
      });
      outstanding = closing;
      dueDate = this.nextDate(dueDate, input.repaymentFrequency);
    }
    const totalPrincipal = lines.reduce((sum, line) => sum.plus(line.principal).plus(line.balloon), new Decimal(0));
    const totalInterest = lines.reduce((sum, line) => sum.plus(line.interest), new Decimal(0));
    const totalPayment = lines.reduce((sum, line) => sum.plus(line.payment), new Decimal(0));
    return {
      formulaVersion: input.formulaVersion,
      periodicRate: precise(periodicRate).toFixed(input.calculationScale),
      totalPrincipal: money(totalPrincipal).toFixed(input.currencyScale),
      totalInterest: money(totalInterest).toFixed(input.currencyScale),
      totalPayment: money(totalPayment).toFixed(input.currencyScale),
      balloonAmount: money(balloon).toFixed(input.currencyScale),
      instalments: lines,
      traceLinks: [
        { relationType: 'CALCULATED_FROM', targetType: 'PRODUCT_VERSION', targetId: input.productVersionId },
        { relationType: 'FINANCED_BY', targetType: 'FINANCING_BANK', targetId: input.financingBankId },
        { relationType: 'USES_FORMULA', targetType: 'FORMULA_VERSION', targetId: input.formulaVersion, targetVersion: input.formulaVersion },
      ],
    };
  }

  private positive(value: string, field: string) {
    const decimal = new Decimal(value);
    if (!decimal.greaterThan(0)) throw new Error(`${field} must be greater than zero`);
    return decimal;
  }

  private parseDate(value: string) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw new Error('firstDueDate is invalid');
    return date;
  }

  private formatDate(date: Date) { return date.toISOString().slice(0, 10); }

  private nextDate(current: Date, frequency: RepaymentFrequency) {
    const next = new Date(current);
    if (frequency === RepaymentFrequency.DAILY) next.setUTCDate(next.getUTCDate() + 1);
    if (frequency === RepaymentFrequency.WEEKLY) next.setUTCDate(next.getUTCDate() + 7);
    if (frequency === RepaymentFrequency.FORTNIGHTLY) next.setUTCDate(next.getUTCDate() + 14);
    if ([RepaymentFrequency.MONTHLY, RepaymentFrequency.QUARTERLY].includes(frequency)) {
      const months = frequency === RepaymentFrequency.MONTHLY ? 1 : 3;
      const day = current.getUTCDate();
      const endOfMonth = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate() === day;
      next.setUTCDate(1); next.setUTCMonth(next.getUTCMonth() + months);
      const targetEnd = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(endOfMonth ? targetEnd : Math.min(day, targetEnd));
    }
    return next;
  }
}
