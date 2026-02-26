import axios from 'axios';
import { okx } from 'ccxt';
import { RSI, SMA, EMA, BollingerBands } from 'technicalindicators';

export interface MarketData {
    ahr999: number;
    currentPrice: number;
    // 日线指标
    dailyMA200: number;
    dailyEMA20: number;
    // 4小时指标
    fourHourRSI: number;
    fourHourLowerBand: number;
    fourHourChange: number; // 4H 周期内涨跌幅
}

/**
 * 获取 ahr999 指数
 */
export async function fetchAhr999(): Promise<number> {
    try {
        const response = await axios.get('https://api.coinglass.com/api/index/ahr999');
        if (response.data && response.data.data) {
            const latest = response.data.data[response.data.data.length - 1];
            return latest.ahr999;
        }
        return 0.6;
    } catch (error) {
        console.warn('获取 ahr999 失败，使用保守默认值 0.8');
        return 0.8;
    }
}

/**
 * 从 OKX 获取行情与指标
 */
export async function getMarketData(exchange: okx, symbol: string = 'ETH/USDT'): Promise<MarketData> {
    // 1. 获取 ahr999
    const ahr999 = await fetchAhr999();

    // 2. 获取日线数据 (用于 MA200, EMA20)
    const dailyOhlcv = await exchange.fetchOHLCV(symbol, '1d', undefined, 250);
    const dailyCloses = dailyOhlcv.map(d => d[4] as number);

    const dailyMA200Arr = SMA.calculate({ values: dailyCloses, period: 200 });
    const dailyEMA20Arr = EMA.calculate({ values: dailyCloses, period: 20 });

    const dailyMA200 = dailyMA200Arr[dailyMA200Arr.length - 1]!;
    const dailyEMA20 = dailyEMA20Arr[dailyEMA20Arr.length - 1]!;

    // 3. 获取 4小时数据 (用于 RSI, 布林带)
    const fourHourOhlcv = await exchange.fetchOHLCV(symbol, '4h', undefined, 100);
    const fourHourCloses = fourHourOhlcv.map(d => d[4] as number);
    const currentPrice = fourHourCloses[fourHourCloses.length - 1]!;

    // 4H 涨跌幅 (当前价格相对于本 4H 周期开盘价)
    const current4HOpen = fourHourOhlcv[fourHourOhlcv.length - 1]![1] as number;
    const fourHourChange = (currentPrice - current4HOpen) / current4HOpen;

    const rsi4HArr = RSI.calculate({ values: fourHourCloses, period: 14 });
    const bb4HArr = BollingerBands.calculate({
        values: fourHourCloses,
        period: 20,
        stdDev: 2
    });

    const fourHourRSI = rsi4HArr[rsi4HArr.length - 1]!;
    const fourHourLowerBand = bb4HArr[bb4HArr.length - 1]!.lower;

    return {
        ahr999,
        currentPrice,
        dailyMA200,
        dailyEMA20,
        fourHourRSI,
        fourHourLowerBand,
        fourHourChange
    };
}

