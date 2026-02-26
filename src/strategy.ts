import { MarketData } from './data.js';

export interface StrategyResult {
    signal: boolean; // 是否触发买入信号
    baseAmount: number;
    adjustment: number;
    finalAmount: number;
    reason: string[];
}

/**
 * 核心定投策略引擎 (4H 级别超卖共振版)
 */
export function calculateInvestment(data: MarketData): StrategyResult {
    const {
        ahr999,
        currentPrice,
        dailyMA200,
        dailyEMA20,
        fourHourRSI,
        fourHourLowerBand,
        fourHourChange
    } = data;
    const reasons: string[] = [];

    // --- 1. 熔断与极端行情规则 ---
    if (fourHourChange <= -0.10) {
        reasons.push(`🚨 触发“312/519”极端行情：4H 内跌幅(${(fourHourChange * 100).toFixed(2)}%)超过 10%！`);
        reasons.push("无视所有指标，直接执行 100U 特例买入。");
        return {
            signal: true,
            baseAmount: 100,
            adjustment: 0,
            finalAmount: 100,
            reason: reasons
        };
    }

    // --- 2. 检查买入信号必选条件 ---
    const isOverSold = currentPrice < fourHourLowerBand && fourHourRSI < 35;
    const isMacroSafe = ahr999 < 1.2;

    if (!isOverSold) {
        reasons.push(`未触发 4H 超卖共振: 当前价(${currentPrice})未跌破布林下轨(${fourHourLowerBand.toFixed(2)}) 或 RSI(${fourHourRSI.toFixed(2)}) >= 35`);
        return { signal: false, baseAmount: 0, adjustment: 0, finalAmount: 0, reason: reasons };
    }

    if (!isMacroSafe) {
        reasons.push(`宏观处于高估/泡沫期: ahr999(${ahr999.toFixed(2)}) >= 1.2，停止执行。`);
        return { signal: false, baseAmount: 0, adjustment: 0, finalAmount: 0, reason: reasons };
    }

    reasons.push("✅ 触发 4H 超卖共振买入信号！");

    // --- 3. 动态金额规划 ---
    let baseAmount = 0;
    let adjustment = 0;

    // 第一层：基于 ahr999 的宏观基数
    if (ahr999 < 0.45) {
        baseAmount = 50;
        reasons.push(`- ahr999(${ahr999.toFixed(2)}) < 0.45: 极度低估，基础额度 50U`);
    } else {
        baseAmount = 30;
        reasons.push(`- 0.45 <= ahr999(${ahr999.toFixed(2)}) < 1.2: 定投区间，基础额度 30U`);
    }

    // 第二层：基于日线指标的微调
    if (currentPrice < dailyMA200) {
        adjustment += 10;
        reasons.push(`- 价格(${currentPrice}) < 日线 MA200(${dailyMA200.toFixed(2)}): 深蹲区加码 +10U`);
    }

    if (currentPrice > dailyEMA20) {
        adjustment += 10;
        reasons.push(`- 价格(${currentPrice}) > 日线 EMA20(${dailyEMA20.toFixed(2)}): 处于上升趋势洗盘，加码 +10U`);
    }

    const finalAmount = baseAmount + adjustment;

    return {
        signal: true,
        baseAmount,
        adjustment,
        finalAmount,
        reason: reasons
    };
}

