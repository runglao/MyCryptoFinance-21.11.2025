// Элементы DOM - Минтинг
const mintStatus = document.getElementById('mintStatus');
const mintForm = document.getElementById('mintForm');
const mintAmountInput = document.getElementById('mintAmount');
const costDisplay = document.getElementById('costDisplay');
const ethAmountInput = document.getElementById('ethAmount');
const mcfResultDisplay = document.getElementById('mcfResult');

// Элементы DOM - Общие
const connectButton = document.getElementById('connectButton');
const networkDisplay = document.querySelector('#networkDisplay span');
const balanceDisplay = document.querySelector('#balanceDisplay span');

// Асинхронно запрашивает и устанавливает динамическую цену минтинга токена MCF (ETH за 1 MCF) из контракта.
async function getMintPrice() {
    if (!tokenContract || !provider) {
        mintStatus.textContent = 'Ошибка: Контракт или провайдер не инициализированы.';
        return;
    }

    try {
        mintStatus.textContent = 'Загрузка цены минтинга...';
        
        // *** ИСПРАВЛЕНИЕ #3: Делаем форму минта видимой до запроса цены ***
        if (mintForm) {
            mintForm.classList.remove('hidden');
        }

        dynamicMintPrice = await tokenContract.mintPrice();
        
        if (dynamicMintPrice.isZero()) {
            mintStatus.textContent = '❌ Внимание! Цена минтинга (mintPrice) в контракте установлена на 0.';
        } else {
            mintStatus.textContent = '';
        }
        
        updateCost();

    } catch (err) {
        console.error("Ошибка получения цены:", err);
        mintStatus.textContent = `❌ Не удалось загрузить цену. Ошибка: ${err.message.substring(0, 50)}...`;
        dynamicMintPrice = null; 
    }
}

// Рассчитывает и отображает общую стоимость в ETH, необходимую для минта заданного количества MCF.
function updateCost() { 
    if (!dynamicMintPrice || dynamicMintPrice.isZero()) return;
    const amount = mintAmountInput.value;
    if (isNaN(amount) || amount <= 0) {
        costDisplay.textContent = 'Стоимость: 0 ETH';
        ethAmountInput.value = '';
        mcfResultDisplay.textContent = 'Вы получите: 0 MCF';
        return;
    }
    try {
        const amountBN = parseMcf(amount).div(EIGHTEEN_DECIMALS); 
        const totalPaymentWei = amountBN.mul(dynamicMintPrice);
        const totalPaymentEth = ethers.utils.formatEther(totalPaymentWei);
        
        costDisplay.textContent = `Стоимость: ${parseFloat(totalPaymentEth).toFixed(6)} ETH (плюс газ)`;
        ethAmountInput.value = parseFloat(totalPaymentEth).toFixed(6);
        mcfResultDisplay.textContent = `Вы получите: ${amount} MCF`;
    } catch (err) {
        costDisplay.textContent = 'Ошибка расчета';
    }
}

// Рассчитывает, сколько токенов MCF пользователь получит за введенное количество ETH.
function calculateMcfForEth() { 
    if (!dynamicMintPrice || dynamicMintPrice.isZero()) return;
    const ethAmount = ethAmountInput.value;
    if (isNaN(ethAmount) || ethAmount <= 0) {
        mcfResultDisplay.textContent = 'Вы получите: 0 MCF';
        mintAmountInput.value = '';
        return;
    }
    try {
        const ethInWei = ethers.utils.parseEther(ethAmount);
        
        const mcfAmount = ethInWei.div(dynamicMintPrice).toString();
        
        mcfResultDisplay.textContent = `Вы получите: ${mcfAmount} MCF`;
        mintAmountInput.value = mcfAmount;
        costDisplay.textContent = `Стоимость: ${ethAmount} ETH (плюс газ)`;
    } catch (err) {
        mcfResultDisplay.textContent = 'Ошибка расчета';
    }
}

// Выполняет транзакцию минта (покупки) токенов MCF, передавая ETH в поле value контракта.
async function mintTokens() {
    if (!signer || !tokenContract || !dynamicMintPrice) {
        mintStatus.textContent = 'Пожалуйста, подключите кошелек.';
        return;
    }
    if (dynamicMintPrice.isZero()) {
          mintStatus.textContent = '❌ Невозможно минтить. Цена токена равна 0.';
          return;
    }

    const amount = mintAmountInput.value;
    if (isNaN(amount) || amount <= 0) {
        mintStatus.textContent = 'Введите корректное количество MCF.';
        return;
    }
    
    try {
        const amountBN = parseMcf(amount).div(EIGHTEEN_DECIMALS); 
        const totalPaymentWei = amountBN.mul(dynamicMintPrice);

        mintStatus.textContent = 'Ожидание подтверждения транзакции...';

        const tx = await tokenContract.mint(amountBN, {
            value: totalPaymentWei
        });

        mintStatus.textContent = 'Транзакция отправлена, ожидаем подтверждения...';
        await tx.wait();

        mintStatus.textContent = `✅ Успешно заминтили ${amount} MCF!`;
        alert(`🎉 Поздравляем! Вы успешно заминтили ${amount} MCF токенов!`);

        mintAmountInput.value = '';
        ethAmountInput.value = '';
        updateUI(); 
        updateStakingUI(); 
        
    } catch (err) {
        console.error("Ошибка минтинга:", err);
        if (err.code === 4001) {
            mintStatus.textContent = '❌ Транзакция отклонена пользователем.';
        } else {
            const errorMsg = err.data && err.data.message ? err.data.message : err.message;
            if (errorMsg.includes("Max supply limit reached")) {
                mintStatus.textContent = '❌ Ошибка: Достигнут лимит общего предложения токена (MAX_SUPPLY).';
            } else {
                mintStatus.textContent = `❌ Ошибка. Проверьте: достаточно ли ETH, лимиты и цену. Ошибка: ${errorMsg.substring(0, 70)}...`;
            }
        }
    }
}