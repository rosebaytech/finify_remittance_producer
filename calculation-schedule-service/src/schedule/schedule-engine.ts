import Decimal from 'decimal.js';
import {
  CalculateScheduleDto,
  CalculationStrategy,
  DayCountConvention,
  InstalmentMethod,
  QuotePeriod,
  RepaymentFrequency,
  RoundingMode,
} from './schedule.dto';

export type ScheduleLine = {
  instalmentNumber: number;
  dueDate: string;
  openingPrincipal: string;
  principal: string;
  interest: string;
  payment: string;
  closingPrincipal: string;
  balloon: string;
};
export type ScheduleResult = {
  formulaVersion: string;
  periodicRate: string;
  totalPrincipal: string;
  totalInterest: string;
  totalPayment: string;
  balloonAmount: string;
  instalments: ScheduleLine[];
  traceLinks: Array<{
    relationType: string;
    targetType: string;
    targetId: string;
    targetVersion?: string;
  }>;
};

const quotePeriods = {
  [QuotePeriod.DAILY]: 365,
  [QuotePeriod.WEEKLY]: 52,
  [QuotePeriod.MONTHLY]: 12,
  [QuotePeriod.ANNUAL]: 1,
};
const paymentPeriods = {
  [RepaymentFrequency.DAILY]: 365,
  [RepaymentFrequency.WEEKLY]: 52,
  [RepaymentFrequency.FORTNIGHTLY]: 26,
  [RepaymentFrequency.SEMI_MONTHLY]: 24,
  [RepaymentFrequency.MONTHLY]: 12,
  [RepaymentFrequency.QUARTERLY]: 4,
  [RepaymentFrequency.ANNUAL]: 1,
};
const rounding = {
  [RoundingMode.HALF_UP]: Decimal.ROUND_HALF_UP,
  [RoundingMode.HALF_EVEN]: Decimal.ROUND_HALF_EVEN,
  [RoundingMode.DOWN]: Decimal.ROUND_DOWN,
  [RoundingMode.UP]: Decimal.ROUND_UP,
};

export class ScheduleEngine {
  calculate(input: CalculateScheduleDto): ScheduleResult {
    Decimal.set({
      precision: Math.max(28, input.calculationScale + 12),
      rounding: rounding[input.roundingMode],
    });
    const principal = this.positive(input.financedAmount, 'financedAmount');
    const balloon = new Decimal(input.balloonAmount || 0);
    if (balloon.isNegative() || balloon.greaterThan(principal))
      throw new Error('balloonAmount must be between zero and financedAmount');
    const quotedRate = new Decimal(input.quotedRate);
    if (quotedRate.isNegative())
      throw new Error('quotedRate cannot be negative');
    if (
      input.strategy === CalculationStrategy.ZERO_INTEREST &&
      !quotedRate.isZero()
    )
      throw new Error('ZERO_INTEREST requires a zero quotedRate');
    const freePeriods = input.interestFreeInstalments || 0;
    if (freePeriods > input.termCount)
      throw new Error('interestFreeInstalments cannot exceed termCount');
    if (
      input.dayCountConvention !== DayCountConvention.FIXED_PERIODIC &&
      !input.accrualStartDate
    )
      throw new Error(
        'accrualStartDate is required for an exact-day calculation',
      );
    const annualRate = quotedRate.div(100).mul(quotePeriods[input.quotePeriod]);
    const fixedRate = annualRate.div(paymentPeriods[input.repaymentFrequency]);
    const dueDates = this.dueDates(
      this.parseDate(input.firstDueDate),
      input.termCount,
      input.repaymentFrequency,
    );
    const periodRates = dueDates.map((due, index) => {
      if (
        input.strategy === CalculationStrategy.ZERO_INTEREST ||
        index < freePeriods
      )
        return new Decimal(0);
      if (input.dayCountConvention === DayCountConvention.FIXED_PERIODIC)
        return fixedRate;
      const start =
        index === 0
          ? this.parseDate(input.accrualStartDate as string)
          : dueDates[index - 1];
      if (due <= start)
        throw new Error('Each due date must be after its accrual start date');
      return annualRate.mul(
        this.yearFraction(start, due, input.dayCountConvention),
      );
    });
    const money = (value: Decimal) =>
      value.toDecimalPlaces(input.currencyScale, rounding[input.roundingMode]);
    const precise = (value: Decimal) =>
      value.toDecimalPlaces(
        input.calculationScale,
        rounding[input.roundingMode],
      );
    const amortising = principal.minus(balloon);
    const flatInterest =
      input.strategy === CalculationStrategy.FLAT
        ? periodRates.reduce(
            (sum, rate) => sum.plus(principal.mul(rate)),
            new Decimal(0),
          )
        : new Decimal(0);
    const equalPayment = this.equalPayment(
      input,
      principal,
      balloon,
      amortising,
      flatInterest,
      periodRates,
    );
    const lines: ScheduleLine[] = [];
    let outstanding = principal;
    let bulletInterest = new Decimal(0);
    for (let index = 0; index < input.termCount; index += 1) {
      const opening = outstanding,
        last = index === input.termCount - 1;
      const calculatedInterest =
        input.strategy === CalculationStrategy.FLAT
          ? principal.mul(periodRates[index])
          : input.strategy === CalculationStrategy.ZERO_INTEREST
            ? new Decimal(0)
            : outstanding.mul(periodRates[index]);
      let interest = calculatedInterest,
        principalDue: Decimal;
      if (input.instalmentMethod === InstalmentMethod.BULLET) {
        bulletInterest = bulletInterest.plus(calculatedInterest);
        interest = last ? bulletInterest : new Decimal(0);
        principalDue = last ? outstanding.minus(balloon) : new Decimal(0);
      } else if (input.instalmentMethod === InstalmentMethod.INTEREST_ONLY)
        principalDue = last ? outstanding.minus(balloon) : new Decimal(0);
      else if (input.instalmentMethod === InstalmentMethod.EQUAL_PRINCIPAL)
        principalDue = amortising.div(input.termCount);
      else if (
        [CalculationStrategy.FLAT, CalculationStrategy.ZERO_INTEREST].includes(
          input.strategy,
        )
      )
        principalDue = amortising.div(input.termCount);
      else principalDue = equalPayment.minus(interest);
      let roundedPrincipal = money(principalDue);
      const roundedInterest = money(interest);
      const balloonDue = last ? balloon : new Decimal(0);
      if (last) roundedPrincipal = money(outstanding.minus(balloonDue));
      if (roundedPrincipal.isNegative())
        throw new Error(
          'Calculated principal became negative; review balloon, rate, and term settings',
        );
      const closing = money(
        outstanding.minus(roundedPrincipal).minus(balloonDue),
      );
      const payment = money(
        roundedPrincipal.plus(roundedInterest).plus(balloonDue),
      );
      lines.push({
        instalmentNumber: index + 1,
        dueDate: this.formatDate(dueDates[index]),
        openingPrincipal: money(opening).toFixed(input.currencyScale),
        principal: roundedPrincipal.toFixed(input.currencyScale),
        interest: roundedInterest.toFixed(input.currencyScale),
        payment: payment.toFixed(input.currencyScale),
        closingPrincipal: closing.toFixed(input.currencyScale),
        balloon: money(balloonDue).toFixed(input.currencyScale),
      });
      outstanding = closing;
    }
    const totalPrincipal = lines.reduce(
      (sum, line) => sum.plus(line.principal).plus(line.balloon),
      new Decimal(0),
    );
    const totalInterest = lines.reduce(
      (sum, line) => sum.plus(line.interest),
      new Decimal(0),
    );
    const totalPayment = lines.reduce(
      (sum, line) => sum.plus(line.payment),
      new Decimal(0),
    );
    return {
      formulaVersion: input.formulaVersion,
      periodicRate: precise(periodRates[0] ?? new Decimal(0)).toFixed(
        input.calculationScale,
      ),
      totalPrincipal: money(totalPrincipal).toFixed(input.currencyScale),
      totalInterest: money(totalInterest).toFixed(input.currencyScale),
      totalPayment: money(totalPayment).toFixed(input.currencyScale),
      balloonAmount: money(balloon).toFixed(input.currencyScale),
      instalments: lines,
      traceLinks: [
        {
          relationType: 'CALCULATED_FROM',
          targetType: 'PRODUCT_VERSION',
          targetId: input.productVersionId,
        },
        {
          relationType: 'FINANCED_BY',
          targetType: 'FINANCING_BANK',
          targetId: input.financingBankId,
        },
        {
          relationType: 'USES_FORMULA',
          targetType: 'FORMULA_VERSION',
          targetId: input.formulaVersion,
          targetVersion: input.formulaVersion,
        },
      ],
    };
  }
  private equalPayment(
    input: CalculateScheduleDto,
    principal: Decimal,
    balloon: Decimal,
    amortising: Decimal,
    flatInterest: Decimal,
    rates: Decimal[],
  ) {
    if (input.instalmentMethod !== InstalmentMethod.EQUAL_INSTALMENT)
      return new Decimal(0);
    if (
      [CalculationStrategy.FLAT, CalculationStrategy.ZERO_INTEREST].includes(
        input.strategy,
      )
    )
      return amortising.plus(flatInterest).div(input.termCount);
    let discount = new Decimal(1),
      sum = new Decimal(0);
    for (const rate of rates) {
      discount = discount.div(new Decimal(1).plus(rate));
      sum = sum.plus(discount);
    }
    return sum.isZero()
      ? amortising.div(input.termCount)
      : principal.minus(balloon.mul(discount)).div(sum);
  }
  private yearFraction(start: Date, end: Date, convention: DayCountConvention) {
    if (convention === DayCountConvention.ACTUAL_365)
      return new Decimal(this.days(start, end)).div(365);
    if (convention === DayCountConvention.ACTUAL_360)
      return new Decimal(this.days(start, end)).div(360);
    if (convention === DayCountConvention.THIRTY_E_360) {
      const days =
        (end.getUTCFullYear() - start.getUTCFullYear()) * 360 +
        (end.getUTCMonth() - start.getUTCMonth()) * 30 +
        (Math.min(30, end.getUTCDate()) - Math.min(30, start.getUTCDate()));
      return new Decimal(days).div(360);
    }
    let cursor = new Date(start),
      fraction = new Decimal(0);
    while (cursor < end) {
      const yearEnd = new Date(Date.UTC(cursor.getUTCFullYear() + 1, 0, 1)),
        segmentEnd = yearEnd < end ? yearEnd : end;
      const leap =
        new Date(Date.UTC(cursor.getUTCFullYear(), 1, 29)).getUTCMonth() === 1;
      fraction = fraction.plus(
        new Decimal(this.days(cursor, segmentEnd)).div(leap ? 366 : 365),
      );
      cursor = segmentEnd;
    }
    return fraction;
  }
  private days(start: Date, end: Date) {
    return Math.round((end.getTime() - start.getTime()) / 86400000);
  }
  private positive(value: string, field: string) {
    const result = new Decimal(value);
    if (!result.greaterThan(0))
      throw new Error(`${field} must be greater than zero`);
    return result;
  }
  private parseDate(value: string) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw new Error('Date input is invalid');
    return date;
  }
  private formatDate(date: Date) {
    return date.toISOString().slice(0, 10);
  }
  private dueDates(first: Date, count: number, frequency: RepaymentFrequency) {
    const dates: Date[] = [];
    let current = first;
    for (let i = 0; i < count; i += 1) {
      dates.push(current);
      current = this.nextDate(current, frequency);
    }
    return dates;
  }
  private nextDate(current: Date, frequency: RepaymentFrequency) {
    const next = new Date(current);
    if (frequency === RepaymentFrequency.DAILY)
      next.setUTCDate(next.getUTCDate() + 1);
    if (frequency === RepaymentFrequency.WEEKLY)
      next.setUTCDate(next.getUTCDate() + 7);
    if (frequency === RepaymentFrequency.FORTNIGHTLY)
      next.setUTCDate(next.getUTCDate() + 14);
    if (frequency === RepaymentFrequency.SEMI_MONTHLY) {
      const day = current.getUTCDate(),
        monthEnd = new Date(
          Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0),
        ).getUTCDate();
      if (day === 15) next.setUTCDate(monthEnd);
      else if (day === monthEnd) {
        next.setUTCDate(1);
        next.setUTCMonth(next.getUTCMonth() + 1);
        next.setUTCDate(15);
      } else
        throw new Error(
          'SEMI_MONTHLY schedules must start on the 15th or the final calendar day',
        );
    }
    if (
      [
        RepaymentFrequency.MONTHLY,
        RepaymentFrequency.QUARTERLY,
        RepaymentFrequency.ANNUAL,
      ].includes(frequency)
    ) {
      const months =
        frequency === RepaymentFrequency.MONTHLY
          ? 1
          : frequency === RepaymentFrequency.QUARTERLY
            ? 3
            : 12;
      const day = current.getUTCDate(),
        endOfMonth =
          new Date(
            Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0),
          ).getUTCDate() === day;
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + months);
      const targetEnd = new Date(
        Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
      ).getUTCDate();
      next.setUTCDate(endOfMonth ? targetEnd : Math.min(day, targetEnd));
    }
    return next;
  }
}
