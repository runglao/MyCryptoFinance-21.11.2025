// Вспомогательная функция для форматирования и обновления HTML-элемента с новой ценой
function updatePriceDisplay(elementId, price) {
    const element = document.getElementById(elementId);
    if (element) {
        let formattedPrice = parseFloat(price).toFixed(2); 
        
        if (parseFloat(price) < 10) {
             formattedPrice = parseFloat(price).toFixed(4);
        }
        
        element.textContent = `$${formattedPrice}`;
        
        // Опционально: Можно добавить класс для визуального эффекта обновления
        // element.classList.add('price-update-animation');
        // setTimeout(() => element.classList.remove('price-update-animation'), 500);
    }
}

// Отправляет запрос к API Binance, 
// чтобы получить и обновить текущие цены на криптовалюты (BTC, ETH и др.) в интерфейсе.
async function fetchBinancePrices() {
    try {
        
        const symbolsParam = JSON.stringify(SYMBOLS_TO_FETCH);
        const url = `${BINANCE_API_URL}?symbols=${symbolsParam}`;

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Ошибка HTTP: ${response.status}`);
        }
        const data = await response.json();

        // Обрабатываем массив данных
        data.forEach(item => {
            // Например, symbol: "BTCUSDT", price: "60000.50"
            const symbolBase = item.symbol.replace('USDT', '').toLowerCase(); // btc, eth, xrp, ...
            
            // Находим соответствующий элемент по ID (например, 'btc-price')
            const elementId = `${symbolBase}-price`; 
            
            updatePriceDisplay(elementId, item.price);
        });

    } catch (error) {
        console.error("❌ Ошибка при получении котировок с Binance:", error);
        // Можно добавить обновление статуса на UI
    }
}

// Выполняет транзакцию отправки токенов MCF на указанный адрес получателя
async function sendTokens() {
    // Проверка наличия подключения и контракта
    if (!signer || !tokenContract) {
        transferStatus.textContent = 'Пожалуйста, подключите кошелек.';
        transferStatus.classList.remove('success');
        return;
    }

    const recipient = recipientAddressInput.value.trim();
    const amount = transferAmountInput.value;

    // Проверка: Адрес и Сумма
    if (!recipient || !ethers.utils.isAddress(recipient)) {
        transferStatus.textContent = '❌ Введите корректный адрес получателя.';
        transferStatus.classList.remove('success');
        return;
    }
    if (isNaN(amount) || parseFloat(amount) <= 0) {
        transferStatus.textContent = '❌ Введите корректное количество MCF.';
        transferStatus.classList.remove('success');
        return;
    }
    
    // Отключаем кнопку на время транзакции
    sendTokenButton.disabled = true;
    transferStatus.textContent = 'Ожидание подтверждения транзакции в MetaMask...';
    transferStatus.classList.remove('success');

    try {
        // Преобразование десятичного числа (Amount) в формат BigNumber (Wei)
        const amountWei = parseMcf(amount); 
        
        if (amountWei.isZero()) throw new Error("Невозможно отправить нулевую сумму.");
        
        // 3. ОТПРАВКА ТРАНЗАКЦИИ
        // Вызов метода transfer(адрес, сумма) контракта ERC-20
        const tx = await tokenContract.transfer(recipient, amountWei); 

        transferStatus.textContent = 'Транзакция отправлена, ожидаем подтверждения блокчейна...';

        // Ожидание завершения транзакции
        await tx.wait();

        
        
        // ВАЖНО: Замените 'etherscan.io' на адрес вашего блоксплорера (например, 'polygonscan.com'), если вы используете другую сеть.
        const blockExplorerUrl = `https://sepolia.etherscan.io/tx/${tx.hash}`; 
        const shortHash = `${tx.hash.substring(0, 6)}...${tx.hash.substring(tx.hash.length - 4)}`;

        transferStatus.innerHTML = `
            ✅ Успешно отправлено ${parseFloat(amount).toFixed(2)} MCF!
            <br>
            Проверить: <a href="${blockExplorerUrl}" target="_blank" style="color: #66ff66; text-decoration: underline;">${shortHash}</a>
        `;
        
        
        transferStatus.classList.add('success');
        
        // Очистка и обновление UI
        recipientAddressInput.value = '';
        transferAmountInput.value = '';
        updateMcfBalance(); // Обновление баланса на странице

    } catch (err) {
        console.error("Ошибка отправки токена:", err);
        let msg = 'Произошла ошибка транзакции.';
        
        if (err.code === 4001) {
            msg = '❌ Транзакция отклонена пользователем.';
        } else if (err.message.includes("insufficient funds")) {
             msg = '❌ Недостаточно ETH для газа или MCF на балансе.';
        } else if (err.reason) {
             msg = `❌ Ошибка: ${err.reason}`;
        }
        
        transferStatus.textContent = msg;
        transferStatus.classList.remove('success');
        
    } finally {
        sendTokenButton.disabled = false;
    }
}

// Вспомогательная функция для обновления общего статуса (например, в блоке минтинга)
function setStatus(message, isError) {
    if (mintStatus) {
        mintStatus.textContent = message;
        mintStatus.style.color = isError ? '#ff6b6b' : '#4CAF50'; 
    }
}

// Дополнительный слушатель, который привязывает функцию sendTokens к кнопке отправки.
window.addEventListener('load', () => {
    
    const sendButton = document.getElementById('sendTokenButton');
    if (sendButton) {
        sendButton.addEventListener('click', sendTokens);
    }
});

// Настраиваем автоматическое обновление каждые 15 секунд
// Binance позволяет делать много запросов, но 15 секунд — разумный интервал.
setInterval(fetchBinancePrices, 15000);
fetchBinancePrices(); 


 










