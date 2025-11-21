// Элементы DOM - Стейкинг
const stakingForm = document.getElementById('stakingForm');
const stakingStatus = document.getElementById('stakingStatus');
const mcfBalanceDisplay = document.getElementById('mcfBalanceDisplay');
const stakeAmountInput = document.getElementById('stakeAmount');
const stakeTierSelect = document.getElementById('stakeTier');
const userStakesContainer = document.getElementById('newStakesContainer');
const stakePeriodSelect = document.getElementById('stakePeriod');
const calculatorResultDisplay = document.querySelector('#calculatorResult .result-value');

// ФУНКЦИИ СТЕЙКИНГА
async function loadAllStakes() {
    if (!currentAccount || !stakingContract) {
        return;
    }
    
    if (window.isStakesLoading) {
        console.warn("Попытка повторной загрузки стейков, пока предыдущая не завершена.");
        return;
    }
    window.isStakesLoading = true;
   
    if (window.timerIntervals && typeof window.timerIntervals === 'object') {
        Object.values(window.timerIntervals).forEach(clearInterval);
    }
    window.timerIntervals = {}; 
    
    userStakesContainer.innerHTML = ''; 
    
    
    stakingStatus.textContent = 'Загрузка ваших стейков...';

    if (stakingForm) {
        stakingForm.classList.remove('hidden');
    }

    try {
        // Получение массива структур Stake от контракта
        const userStakesArray = await stakingContract.getAllUserStakes(currentAccount);

        if (userStakesArray.length === 0) {
            userStakesContainer.innerHTML = `<p id="noStakesMessage" style="color: #ccc;">Нет активных стейков.</p>`;
            stakingStatus.textContent = '';
            return;
        }

        let flexibleAmount = ethers.BigNumber.from(0);
        window.flexibleReward = ethers.BigNumber.from(0); 
        window.flexibleStakeIds = [];

        for (const stake of userStakesArray) {
            // 1. ИЗВЛЕЧЕНИЕ ДАННЫХ ИЗ СТРУКТУРЫ:
            const stakeId = stake.stakeId.toString();
            const amount = stake.amount; 
            
            // ИСПРАВЛЕНИЕ: Безопасное извлечение tierId (enum)
            let tierId;
            if (typeof stake.tier === 'number') {
                tierId = stake.tier;
            } else if (stake.tier && typeof stake.tier.toNumber === 'function') {
                tierId = stake.tier.toNumber();
            } else {
                // Если это строка или объект без toNumber, пытаемся преобразовать в число
                tierId = parseInt(stake.tier);
            }

            // ИСПРАВЛЕНИЕ: Безопасное извлечение startTime
            let startTime;
            if (typeof stake.startTime === 'number') {
                startTime = stake.startTime;
            } else if (stake.startTime && typeof stake.startTime.toNumber === 'function') {
                startTime = stake.startTime.toNumber();
            } else {
                startTime = parseInt(stake.startTime);
            }
            
            // 2. ПОЛУЧЕНИЕ LCOK DURATION ИЗ ЛОКАЛЬНОЙ КОНФИГУРАЦИИ
            if (!TIER_CONFIGS[tierId]) {
                console.warn(`Неизвестный Tier ID: ${tierId}. Пропускаем лот ${stakeId}.`);
                continue;
            }
            const lockDuration = TIER_CONFIGS[tierId].durationSeconds;
            
            const unlockTimestamp = startTime + lockDuration;

            let lotRewardWei = ethers.BigNumber.from(0);
            
            // РАСЧЕТ НАГРАДЫ 
            try {
                // Вызов calculateRewardForLot()
                lotRewardWei = await stakingContract.calculateRewardForLot(stakeId); 
            } catch (e) {
                
                console.warn(`Ошибка при расчете награды для лота ${stakeId}. Пропускаем.`, e);
                continue;
            }
            
            if (tierId === 0) {
                flexibleAmount = flexibleAmount.add(amount);
                
                window.flexibleReward = window.flexibleReward.add(lotRewardWei);
                window.flexibleStakeIds.push(stakeId); 
                continue;
            }

           
            const nowTimestamp = Math.floor(Date.now() / 1000);
            const isUnlocked = nowTimestamp >= unlockTimestamp;
            const isRewardAvailable = !lotRewardWei.isZero(); // Есть ли награда?

            // Логика для кнопки Снять стейк
            const unstakeDisabled = isUnlocked ? '' : 'disabled';
            const unstakeText = isUnlocked ? 'Снять стейк (Unstake)' : 'Дождитесь разблокировки';
            
            // Логика для кнопки Собрать награду
            // Кнопка активна, только если стейк разблокирован И награда > 0
            const claimDisabled = isRewardAvailable ? '' : 'disabled';
            
            let claimText;
            if (isRewardAvailable) {
                claimText = 'Собрать награду';
            } else if (isUnlocked) {
                
                claimText = '✅ Награда собрана'; 
            } else {
                
                claimText = 'Собрать награду';
            }
            

            // Создание карточки для заблокированного лота (Tier 1, 2, 3)
            const card = document.createElement('div');
            card.className = 'stake-card';
            card.innerHTML = `
                <h4>Блокировка на ${TIER_CONFIGS[tierId].name} (${TIER_CONFIGS[tierId].apy} APY)</h4>
                <p>Сумма: <strong>${parseFloat(formatMcf(amount)).toFixed(2)} MCF</strong></p>
                <p>Награда: <strong id="reward-val-${stakeId}">${parseFloat(formatMcf(lotRewardWei)).toFixed(4)} MCF</strong></p> 
                <p>Начало: ${new Date(startTime * 1000).toLocaleString()}</p>
                <div class="timer-display" id="timer-${stakeId}">...</div>
                
                <button class="button-claim-rewards" id="claim-btn-${stakeId}" data-stake-id="${stakeId}" onclick="claimRewards(${stakeId})" ${claimDisabled}>
                    ${claimText}
                </button>
                <button class="button-unstake" id="unstake-btn-${stakeId}" data-stake-id="${stakeId}" onclick="unstakeLot(${stakeId})" ${unstakeDisabled}>
                    ${unstakeText}
                </button>
            `;
            userStakesContainer.appendChild(card);
            
            
            startCountdown(stakeId, unlockTimestamp);
        }

        if (!flexibleAmount.isZero()) {
            const flexibleCard = document.createElement('div');
            flexibleCard.className = 'stake-card flexible-card';
            flexibleCard.innerHTML = `
                <h4>Гибкий (${TIER_CONFIGS[0].apy} APY)</h4>
                <p>Общая сумма: <strong>${parseFloat(formatMcf(flexibleAmount)).toFixed(2)} MCF</strong></p>
                <p>Награда: <strong>${parseFloat(formatMcf(window.flexibleReward)).toFixed(4)} MCF</strong></p> 
                
                <button class="button-claim-rewards-all" id="claim-flexible-rewards-btn" onclick="claimRewardsForFlexibleTier()" disabled>
                    Собрать награды 
                </button>
                
                <button class="button-unstake tier-zero-btn" data-tier-id="0" onclick="unstakeTier(0)">
                    Снять общую сумму и Забрать награду 
                </button>
            `;
            userStakesContainer.insertBefore(flexibleCard, userStakesContainer.firstChild); 
            
            
            const claimAllButton = document.getElementById('claim-flexible-rewards-btn');
            if (claimAllButton) {
                
                if (window.flexibleReward.isZero()) { 
                    claimAllButton.textContent = 'Наград пока нет';
                    claimAllButton.disabled = true;
                } else {
                    claimAllButton.textContent = 'Собрать награды';
                    claimAllButton.disabled = false;
                }
            }
        }

        stakingStatus.textContent = '';
        
    } catch (err) {
        console.error("КРИТИЧЕСКАЯ ОШИБКА загрузки лотов стейкинга:", err);
        stakingStatus.textContent = `❌ Критическая ошибка: Не удалось загрузить лоты. Проверьте консоль для деталей.`;
        userStakesContainer.innerHTML = `<p id="noStakesMessage" style="color: #ccc;">Критическая ошибка загрузки. Проверьте консоль.</p>`;
    } finally {
       
        window.isStakesLoading = false;
        
    }
}

// Отображает стилизованное модальное окно с сообщением об успешном сборе наград.
function showRewardSuccessModal(message) {
    // Используем window.flexibleReward, которая была сохранена в loadAllStakes
    const totalReward = parseFloat(formatMcf(window.flexibleReward)).toFixed(4); 
    
    // 1. Создаем элементы модального окна
    const modal = document.createElement('div');
    modal.id = 'successModal';
    
    // ИСПРАВЛЕННЫЙ CSS для центрирования
    modal.style.cssText = `
        position: fixed; 
        top: 0; 
        left: 0; 
        width: 100%; 
        height: 100%; 
        background-color: rgba(0, 0, 0, 0.7); 
        display: flex; /* Активируем Flexbox */
        justify-content: center; /* Центрируем по горизонтали */
        align-items: center; /* Центрируем по вертикали */
        z-index: 1000;
    `;
    
    const content = document.createElement('div');
    content.style.cssText = `
        background: linear-gradient(135deg, #1f2a38, #3e5066); 
        padding: 30px; 
        border-radius: 12px; 
        text-align: center; 
        color: white; 
        max-width: 400px; 
        box-shadow: 0 10px 25px rgba(0, 0, 0, 0.5);
        /* Дополнительные стили для анимации/видимости */
        opacity: 0;
        transform: scale(0.9);
        transition: opacity 0.3s ease, transform 0.3s ease;
    `;

    content.innerHTML = `
        <h2>🎉 Поздравляем! 🎉</h2>
        <p>Вы успешно собрали награды!</p>
        <p style="font-size: 24px; font-weight: bold; color: #4CAF50; margin: 20px 0;">
            ${totalReward} MCF
        </p>
        <p>${message}</p>
        <button onclick="document.getElementById('successModal').remove()" style="
            background-color: #007bff; color: white; border: none; 
            padding: 10px 20px; border-radius: 6px; margin-top: 15px; cursor: pointer;
            transition: background-color 0.2s;
        ">Закрыть</button>
    `;
    
    modal.appendChild(content);
    document.body.appendChild(modal);
    
    // Небольшая задержка для применения CSS и запуска анимации появления
    setTimeout(() => {
        content.style.opacity = '1';
        content.style.transform = 'scale(1)';
    }, 10);
}

// Собирает накопленные награды для одного активного лота (stakeId) без снятия самого стейка.
async function claimRewards(stakeId) {
    if (!currentAccount || !stakingContract) return;

    const rewardButton = document.getElementById(`claim-btn-${stakeId}`);
    if (!rewardButton) return; 

    // Сохраняем оригинальный текст для восстановления в случае ошибки
    const originalText = rewardButton.textContent;
    
    try {
        // 1. Блокируем кнопку и меняем текст
        rewardButton.textContent = 'Сбор...';
        rewardButton.disabled = true;

        // 2. Отправка транзакции
        const tx = await stakingContract.claimRewards(stakeId);
        
        // Ожидание подтверждения транзакции
        await tx.wait();

        // 3. ⭐ КЛЮЧЕВОЕ ИСПРАВЛЕНИЕ: Показываем "Награда собрана"
        rewardButton.textContent = '✅ Награда собрана'; 
        
        // 4. Ждем 3 секунды, чтобы пользователь увидел результат, 
        // прежде чем полностью обновить UI и сделать кнопку "Наград пока нет".
        await new Promise(resolve => setTimeout(resolve, 3000)); 

        // 5. Полная перезагрузка UI для обновления наград
        await loadAllStakes(); 

    } catch (error) {
        console.error("Ошибка при сборе награды:", error);
        
        // 6. Восстанавливаем состояние кнопки в случае ошибки
        rewardButton.textContent = originalText;
        // Если стейк разблокирован, кнопка должна быть активна.
        // Лучше всего вызвать loadAllStakes() для правильного восстановления состояния.
        await loadAllStakes(); 
        
        alert("Ошибка при сборе награды. См. консоль.");
    }
}

// Снимает (unstake) все активные лоты, принадлежащие к указанному гибкому уровню (Tier 0).
async function unstakeTier(tier) {
    if (!signer || !stakingContract) return;
    
    if (tier !== 0 || !window.flexibleStakeIds || window.flexibleStakeIds.length === 0) {
          stakingStatus.textContent = 'Ошибка: Нет активных гибких стейков для снятия.';
          return;
    }
    
    const stakeIdsToUnstake = window.flexibleStakeIds;
    let successCount = 0;

    try {
        stakingStatus.textContent = `Начало снятия ${stakeIdsToUnstake.length} гибких лотов... (требуется несколько подтверждений)`;

        for (let i = 0; i < stakeIdsToUnstake.length; i++) {
            const stakeId = stakeIdsToUnstake[i];
            
            stakingStatus.textContent = `Ожидание подтверждения Unstake для лота ${i + 1} из ${stakeIdsToUnstake.length} (ID: ${stakeId})...`;
            
            // Вызываем unstakeLot для каждого лота
            const tx = await stakingContract.unstakeLot(stakeId); 

            stakingStatus.textContent = `Транзакция для лота ${i + 1} отправлена, ожидаем подтверждения...`;
            await tx.wait();
            successCount++;
        }

        stakingStatus.textContent = `✅ Успешно! Снято ${successCount} гибких лотов и получена награда.`;
        updateStakingUI();
        
    } catch (err) {
        console.error("КРИТИЧЕСКАЯ ОШИБКА Unstake Tier 0:", err);
        const errorMsg = err.data && err.data.message ? err.data.message : err.message;
        stakingStatus.textContent = `❌ Ошибка! Успешно снято ${successCount} лотов, но транзакция №${successCount + 1} завершилась ошибкой. Проверьте консоль. Ошибка: ${errorMsg.substring(0, 70)}...`;
    }
}

// Собирает награды со всех активных лотов гибкого стейкинга (Tier 0).
async function claimRewardsForFlexibleTier() {
    if (!currentAccount || !stakingContract || !window.flexibleStakeIds || window.flexibleStakeIds.length === 0) {
        alert("Нет активных лотов гибкого стейкинга для сбора наград.");
        return;
    }

    const button = document.getElementById('claim-flexible-rewards-btn');
    const originalText = button.textContent;
    
    button.textContent = 'Обработка...';
    button.disabled = true;

    let totalClaimedRewardWei = ethers.BigNumber.from(0);
    let successfulClaims = 0;
    
    try {
        for (const stakeId of window.flexibleStakeIds) {
            try {
                // Пытаемся вызвать claimRewards. Контракт вернет транзакцию.
                const tx = await stakingContract.claimRewards(stakeId);
                const receipt = await tx.wait();

                successfulClaims++; 
                
            } catch (error) {
                if (error.reason && error.reason.includes("No reward available to claim")) {
                    console.log(`Лот ${stakeId} пропущен: Наград нет.`);
                } else {
                    console.error(`Ошибка при сборе награды для лота ${stakeId}:`, error);
                }
            }
        }
        
        // Пересчитываем общую доступную награду после выполнения всех транзакций
        const currentFlexibleRewardWei = await stakingContract.getTotalReward(currentAccount);
        
        // Используем сумму flexibleReward из loadAllStakes, если она была собрана
        if (successfulClaims > 0) {
            // Для целей демонстрации: сообщим об успешном завершении
            const message = `Благодарим за Вашу Активность`;
            showRewardSuccessModal(message);
        } else {
            alert("Наград для сбора не найдено или произошел сбой.");
        }
        
        // Обновляем UI
        await updateStakingUI();

    } catch (error) {
        console.error("Критическая ошибка при сборе всех гибких наград:", error);
        alert("Критическая ошибка при сборе наград. Проверьте консоль.");
    } finally {
        button.textContent = originalText;
        button.disabled = false;
    }
}

// Снятие заблокированного лота (Tier 1, 2, 3)
async function unstakeLot(stakeId) {
    if (!signer || !stakingContract) return;

    try {
        stakingStatus.textContent = `Ожидание подтверждения Unstake для Лота ID ${stakeId}...`;

        // *** ПРОВЕРКА: stakingContract.unstakeLot(stakeId) - должно работать, если функция есть в ABI
        const tx = await stakingContract.unstakeLot(stakeId);

        stakingStatus.textContent = 'Транзакция Unstake отправлена, ожидаем подтверждения...';
        await tx.wait();

        stakingStatus.textContent = `✅ Успешно! Лоты ID ${stakeId} снят и награда получена.`;
        updateStakingUI();
    } catch (err) {
        console.error("Ошибка Unstake Lot:", err);
        const errorMsg = err.data && err.data.message ? err.data.message : err.message;
        stakingStatus.textContent = `❌ Ошибка Unstake Lot: ${errorMsg.substring(0, 70)}... Убедитесь, что время блокировки истекло!`;
    }
}

// Стейкинг
async function stakeTokens() {
    if (!signer || !stakingContract) return;
    
    const amount = stakeAmountInput.value;
    const tier = parseInt(stakeTierSelect.value);
    
    if (isNaN(amount) || amount <= 0 || tier < 0) {
        stakingStatus.textContent = 'Введите корректное количество и выберите Tier.';
        return;
    }
    
    try {
        const amountWei = parseMcf(amount);
        
        stakingStatus.textContent = `Ожидание подтверждения стейкинга ${amount} MCF...`;

        // *** ПРОВЕРКА: stakingContract.stake(amountWei, tier) - должно работать, если функция есть в ABI
        const tx = await stakingContract.stake(amountWei, tier);

        stakingStatus.textContent = 'Транзакция стейкинга отправлена, ожидаем подтверждения...';
        await tx.wait();

        stakingStatus.textContent = `✅ Успешно! ${amount} MCF застейканы в Tier ${tier}.`;
        stakeAmountInput.value = '';
        updateStakingUI(); 
        
    } catch (err) {
        console.error("Ошибка стейкинга:", err);
        const errorMsg = err.data && err.data.message ? err.data.message : err.message;
        stakingStatus.textContent = `❌ Ошибка стейкинга: ${errorMsg.substring(0, 70)}...`;
    }
}

// Функция служит для глобального обновления всех данных, связанных со стейкингом, в пользовательском интерфейсе.
async function updateStakingUI() {
    await updateMcfBalance();
    await loadAllStakes();
}

// Функция предназначена для получения и отображения текущего баланса токенов MCF подключенного пользователя.
async function updateMcfBalance() {
    if (!currentAccount || !tokenContract) return;

    try {
        const mcfBalanceWei = await tokenContract.balanceOf(currentAccount);
        mcfBalanceDisplay.textContent = parseFloat(formatMcf(mcfBalanceWei)).toFixed(2);
    } catch (err) {
        console.error("Ошибка обновления баланса MCF:", err);
        mcfBalanceDisplay.textContent = 'Ошибка';
    }
}

// Разрешение (Approve)
async function approveStaking() {
    if (!signer || !tokenContract) return;

    try {
        const amountToApprove = ethers.constants.MaxUint256;
        stakingStatus.textContent = 'Ожидание подтверждения Approve...';
        
        const tx = await tokenContract.approve(STAKING_CONTRACT_ADDRESS, amountToApprove);
        stakingStatus.textContent = 'Транзакция Approve отправлена, ожидаем подтверждения...';
        await tx.wait();

        stakingStatus.textContent = '✅ Успешно! Разрешение на стейкинг установлено.';
    } catch (err) {
        console.error("Ошибка Approve:", err);
        stakingStatus.textContent = '❌ Ошибка Approve. Проверьте консоль.';
    }
}

// Основная функция расчета СТЕЙКИНГА
function calculateStakingProfit() {
    const amount = parseFloat(stakeAmountInput.value);
    const periodKey = stakePeriodSelect.value;
    
    // Проверка, что сумма корректна
    if (isNaN(amount) || amount <= 0) {
        calculatorResultDisplay.textContent = '0.00 MCF';
        return;
    }

    const apy = APY_RATES[periodKey];
    const days = PERIOD_DAYS[periodKey];

    if (!apy) {
        // Если период не найден или гибкий APY (который сложен для точного прогноза),
        // можно показать просто APY
        calculatorResultDisplay.textContent = `APY: ${apy * 100}%`;
        return;
    }
    
    // Формула для расчета прибыли за определенное количество дней:
    // Прибыль = Сумма * (APY / 365) * Дни
    const dailyRate = apy / 365;
    const profit = amount * dailyRate * days;

    // Выводим результат (округляем до 2-4 знаков после запятой)
    calculatorResultDisplay.textContent = `${profit.toFixed(4)} MCF`;
}

stakeAmountInput.addEventListener('input', calculateStakingProfit);
stakePeriodSelect.addEventListener('change', calculateStakingProfit);
calculateStakingProfit();

// ФУНКЦИИ ТАЙМЕРА 
function startCountdown(stakeId, unlockTimestamp) {
    // 1. Очистка старого интервала
    if (window.timerIntervals[stakeId]) {
        clearInterval(window.timerIntervals[stakeId]);
    }

    const timerElement = document.getElementById(`timer-${stakeId}`);
    const unstakeButton = document.getElementById(`unstake-btn-${stakeId}`);
    // ⭐ НОВОЕ: Находим кнопку сбора награды
    const claimButton = document.getElementById(`claim-btn-${stakeId}`); 
    
    const unlockTimeMs = unlockTimestamp * 1000;

    function updateTimer() {
        const now = Date.now();
        const remainingTimeMs = unlockTimeMs - now;

        if (timerElement) {
            if (remainingTimeMs <= 0) {
                // --- СТЕЙК РАЗБЛОКИРОВАН ---
                timerElement.textContent = "✅ РАЗБЛОКИРОВАН";
                timerElement.style.color = '#2ecc71';
                
                // Активация кнопки Снять стейк
                if (unstakeButton) {
                    unstakeButton.disabled = false;
                    unstakeButton.textContent = "Снять стейк (Unstake)";
                }
                
                // ⭐ ИСПРАВЛЕНИЕ: Активация кнопки Собрать награду
                if (claimButton) {
                    claimButton.disabled = false;
                    claimButton.textContent = "Собрать награду";
                }
                
                clearInterval(window.timerIntervals[stakeId]);
            } else {
                // --- СТЕЙК ЗАКРЕПЛЕН (Таймер идет) ---
                const remainingSeconds = Math.floor(remainingTimeMs / 1000);
                timerElement.textContent = formatTime(remainingSeconds);
                
                // Деактивация кнопки Снять стейк
                if (unstakeButton) {
                    unstakeButton.disabled = true;
                    unstakeButton.textContent = `Дождитесь разблокировки`;
                }
                
                // ⭐ ИСПРАВЛЕНИЕ: Деактивация кнопки Собрать награду
                if (claimButton) {
                    claimButton.disabled = true;
                }
            }
        } else {
            clearInterval(window.timerIntervals[stakeId]);
        }
    }

    updateTimer();
    // ⭐ ИСПРАВЛЕНИЕ: Используем window.timerIntervals, как в loadAllStakes
    window.timerIntervals[stakeId] = setInterval(updateTimer, 1000); 
}

// Функция предназначена для преобразования секунд в удобный для чтения формат времени (дни, часы, минуты, секунды).
function formatTime(seconds) {
    if (seconds <= 0) return "Разблокирован";
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    
    return `${d}д ${h}ч ${m}м ${s}с`;
}

// Функция предназначена для преобразования количества токенов MCF в формат BigNumber, используемый в блокчейне.
function parseMcf(mcfAmount) {
    if (isNaN(mcfAmount) || mcfAmount === '') return ethers.BigNumber.from(0);
    try {
        return ethers.utils.parseUnits(String(mcfAmount), 18);
    } catch (e) {
        console.error("Ошибка парсинга MCF:", e);
        return ethers.BigNumber.from(0);
    }
}

// Функция предназначена для отображение в пользовательском интерфейсе значений токена MCF (балансы, суммы стейков, награды) 
function formatMcf(weiValue) {
    if (!weiValue || weiValue.isZero()) return '0';
    return ethers.utils.formatUnits(weiValue, 18);
}