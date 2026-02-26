import ccxt from 'ccxt';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { getMarketData } from './data.js';
import { calculateInvestment } from './strategy.js';

dotenv.config();

const config = {
    apiKey: process.env.OKX_API_KEY,
    secret: process.env.OKX_API_SECRET,
    password: process.env.OKX_API_PASSPHRASE,
};

const LAST_BUY_FILE = path.join(process.cwd(), '.last_buy');

function getLastBuyTime(): number {
    if (fs.existsSync(LAST_BUY_FILE)) {
        const content = fs.readFileSync(LAST_BUY_FILE, 'utf8');
        return parseInt(content, 10) || 0;
    }
    return 0;
}

function saveLastBuyTime() {
    fs.writeFileSync(LAST_BUY_FILE, Date.now().toString());
}

async function runDCA() {
    const exchange = new ccxt.okx(config);
    const symbol = 'ETH/USDT';
    const dryRun = process.env.DRY_RUN === 'true';

    try {
        console.log(`\n[${new Date().toLocaleString()}] 检查任务中...`);

        // 1. 冷却机制检查 (24小时)
        const lastBuy = getLastBuyTime();
        const now = Date.now();
        const oneDayMs = 24 * 60 * 60 * 1000;

        // 2. 获取行情
        const data = await getMarketData(exchange, symbol);
        const result = calculateInvestment(data);

        // 如果是极端行情熔断，可以跳过冷却时间
        const isFlashCrash = data.fourHourChange <= -0.10;

        if (!isFlashCrash && (now - lastBuy < oneDayMs)) {
            const hoursLeft = ((oneDayMs - (now - lastBuy)) / (1000 * 60 * 60)).toFixed(1);
            console.log(`[冷却中] 距离上次买入不足 24 小时 (还剩 ${hoursLeft} 小时)，今日已定投或未到时间。`);
            // 除非触发信号，否则不打印太多东西
            if (!result.signal) return;
            console.log('虽然信号触发，但受限于 24H 冷却机制，本次跳过。');
            return;
        }

        console.log('\n--- 策略分析结果 ---');
        console.log(`ahr999: ${data.ahr999.toFixed(2)}`);
        console.log(`4H RSI: ${data.fourHourRSI.toFixed(2)}`);
        console.log(`4H 布林下轨: ${data.fourHourLowerBand.toFixed(2)}`);
        console.log(`日线 MA200: ${data.dailyMA200.toFixed(2)}`);
        console.log(`日线 EMA20: ${data.dailyEMA20.toFixed(2)}`);
        console.log(`当前价格: ${data.currentPrice} USDT`);
        console.log(`4H 涨跌: ${(data.fourHourChange * 100).toFixed(2)}%`);

        console.log('\n决策详情:');
        result.reason.forEach(r => console.log(` - ${r}`));

        if (!result.signal) {
            console.log('\n未满足买入条件，今日跳过。');
            return;
        }

        console.log(`\n最终定投金额: ${result.finalAmount} USDT`);

        // 3. 执行交易
        if (dryRun) {
            console.log('\n[模拟运行] 未执行真实交易。');
            saveLastBuyTime(); // 模拟运行也计入冷却，方便测试
        } else {
            console.log(`\n[正式下单] 正在买入 ${result.finalAmount} USDT 的 ETH...`);
            const order = await exchange.createMarketOrder(symbol, 'buy', undefined, undefined, {
                'tdMode': 'cash',
                'tgtCcy': 'base_ccy',
                'sz': result.finalAmount
            });
            console.log('下单成功！订单ID:', order.id);
            saveLastBuyTime();
        }

    } catch (error: any) {
        console.error('\n[错误] 任务执行失败:');
        console.error(error.message);
    }
}

// 调度逻辑：每 4 小时检查一次比较理想，但为了简单，我们可以每 30 分钟轮询一次
// 或者直接设置为启动后运行一次。
// 在服务器上配合 crontab 使用是最稳妥的。
runDCA();

