// Глобальные переменные
let provider, signer, tokenContract, stakingContract ;
let userAddress = null;
let currentAccount = null; 
let transactionModal;
let mintButtons;
let nftContract;
let isStakesLoading = false;
let timerIntervals = {};
let dynamicMintPrice = null;
let walletConnectedOnce = false;




// Основная функция: подключает кошелек, 
// инициализирует провайдера/сигнера/контракты 
// и запускает начальное обновление всего UI.
async function connectWallet() {
    
     mintButtons = document.querySelectorAll('.mint-button'); 

    const connectButton = document.getElementById('connectButton');
    
    if (!window.ethereum) {
        if (connectButton) {
            connectButton.textContent = 'Установите MetaMask';
            connectButton.disabled = true;
        }
        mintStatus.textContent = 'Пожалуйста, установите MetaMask.';
        stakingStatus.textContent = 'Пожалуйста, установите MetaMask.';
        return;
    }
    
    try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        currentAccount = accounts[0];

        provider = new ethers.providers.Web3Provider(window.ethereum);
        signer = provider.getSigner();
        
        // УНИФИКАЦИЯ ПЕРЕМЕННЫХ
        userAddress = currentAccount; 
        
        tokenContract = new ethers.Contract(TOKEN_CONTRACT_ADDRESS, TOKEN_ABI, signer);
        stakingContract = new ethers.Contract(STAKING_CONTRACT_ADDRESS, STAKING_ABI, signer);

        await updateUI(); 
        
        // ** Загрузка минтинга:
        mintStatus.textContent = 'Загрузка данных минтинга...'; 
        await getMintPrice(); 

        // ** Загрузка стейкинга:
        stakingStatus.textContent = 'Загрузка данных стейкинга...'; 
        // ✅ ВЫЗОВ НА МЕСТЕ: Запускает фактическую загрузку стейкинга
        await updateStakingUI();
        
        // АКТИВАЦИЯ КНОПОК NFT МИНТА
        setupNFTMintListeners(); 
        // console.log("NFT Listeners Activated.");

        // ВЫЗОВ ОБНОВЛЕНИЯ СТАТУСА КНОПОК
        await updateMintButtonStatus(); 

        if (currentAccount) { 
            const shortAddress = currentAccount.substring(0, 6) + "..." + currentAccount.slice(-4);
            connectButton.textContent = shortAddress; 
            connectButton.classList.add('connected');
        } else {
            connectButton.textContent = 'Подключить кошелек'; 
        }
        
        // Устанавливаем слушатели, которые инициируют обновление UI при смене аккаунта/сети
        window.ethereum.on('accountsChanged', handleAccountsChanged);
        window.ethereum.on('chainChanged', () => window.location.reload());
        
    } catch (err) {
        handleAccountsChanged([]);
        
        if (connectButton) {
            connectButton.textContent = 'Подключить кошелек';
            connectButton.classList.remove('connected');
        }

        if (err.code === 4001) {
            mintStatus.textContent = '❌ Подключение отклонено пользователем.';
            stakingStatus.textContent = '❌ Подключение отклонено пользователем.';
        } else {
            mintStatus.textContent = '❌ Ошибка подключения. Убедитесь, что MetaMask разблокирован.';
            stakingStatus.textContent = '❌ Ошибка подключения. Убедитесь, что MetaMask разблокирован.';
            console.error(err);
        }
    }
}

// 🚀 ГЛАВНЫЙ ЗАПУСК Основная функция инициализации Запускается после полной загрузки страницы.
function main() {
    initModalElements(); 
    connectWallet(); 
}
window.addEventListener('load', main);

// Обновляет отображение текущей сети и баланса нативного токена 
// (ETH/sepETH) подключенного кошелька.
async function updateUI() {
    if (!currentAccount || !provider) return;
    
    try {
        const [network, balanceWei] = await Promise.all([
            provider.getNetwork(),
            provider.getBalance(currentAccount)
        ]);

        networkDisplay.textContent = network.name; 
        document.getElementById('networkDisplay').classList.remove('hidden');

        const balanceEth = ethers.utils.formatEther(balanceWei);
        balanceDisplay.textContent = parseFloat(balanceEth).toFixed(4);
        document.getElementById('balanceDisplay').classList.remove('hidden');
        
    } catch (err) {
        console.error("Ошибка обновления UI (сети/баланса):", err);
    }
}

// Слушатель, который обрабатывает смену аккаунта или отключение кошелька, обновляя UI.
function handleAccountsChanged(accounts) {
    const connectButton = document.getElementById('connectButton');
    const userStakesContainer = document.getElementById('userStakesContainer');

    if (accounts.length === 0) {
        currentAccount = null;
        connectButton.textContent = 'Подключить кошелек';
        mintForm.classList.add('hidden');
        stakingForm.classList.add('hidden'); 
        document.getElementById('networkDisplay').classList.add('hidden');
        document.getElementById('balanceDisplay').classList.add('hidden');
        mintStatus.textContent = 'Кошелек отключен.';
        stakingStatus.textContent = 'Кошелек отключен.';

        Object.values(timerIntervals).forEach(clearInterval);
        timerIntervals = {};
        // Очистка стейков
        if (userStakesContainer) {
             userStakesContainer.innerHTML = `<p id="noStakesMessage" style="color: #ccc;">Нет активных заблокированных стейков.</p>`;
        }
        
    } else {
        // ✅ КРИТИЧЕСКОЕ ИЗМЕНЕНИЕ: НЕ ВЫЗЫВАЕМ connectWallet()
        currentAccount = accounts[0];
        
        // Обновляем кнопку
        const shortAddress = currentAccount.substring(0, 6) + "..." + currentAccount.slice(-4);
        connectButton.textContent = shortAddress;
        connectButton.classList.add('connected');

        // Запускаем обновление UI напрямую (асинхронно)
        (async () => {
            // Переинициализация провайдера/сигнера, т.к. аккаунт изменился
            provider = new ethers.providers.Web3Provider(window.ethereum);
            signer = provider.getSigner();
            
            // Запускаем полное обновление UI
            await updateUI(); 
            await updateStakingUI(); // Загружает стейкинг
            await updateMintButtonStatus(); 
        })();
    }
}

// Помогает пользователю переключиться или добавить тестовую сеть Sepolia в MetaMask.
async function addSepoliaChain() {
    if (!window.ethereum) {
        alert('MetaMask не установлен.');
        return;
    }

    try {
        await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: SEPOLIA_PARAMS.chainId }]
        });
        
        alert('Успешно переключено на Sepolia!');
        window.location.reload(); 

    } catch (switchError) {
        if (switchError.code === 4902) {
            try {
                await window.ethereum.request({
                    method: 'wallet_addEthereumChain',
                    params: [SEPOLIA_PARAMS]
                });
                
                alert('Сеть Sepolia добавлена и выбрана!');
                window.location.reload(); 

            } catch (addError) {
                console.error("Ошибка при добавлении сети:", addError);
                alert('Пользователь отклонил добавление сети Sepolia.');
            }
        } else if (switchError.code === 4001) {
            alert('Пользователь отклонил переключение на сеть Sepolia.');
        } else {
            console.error("Ошибка при переключении/добавлении сети:", switchError);
            alert('Не удалось выполнить операцию с сетью. Проверьте консоль.');
        }
    }
}

// Начальная инициализация: проверяет, подключен ли кошелек, и привязывает логику подключения/отключения к кнопке.
window.addEventListener('load', () => {
    if (window.ethereum && window.ethereum.selectedAddress) {
        connectWallet();
    } else if (!window.ethereum) {
          const msg = '❌ MetaMask не обнаружен. Пожалуйста, установите его.';
          mintStatus.textContent = msg;
          stakingStatus.textContent = msg;
    }

    const connectButton = document.getElementById('connectButton');
    if (connectButton) {
        connectButton.addEventListener('click', () => {
            if (currentAccount) {
                handleAccountsChanged([]); 
            } else {
                connectWallet();
            }
        });
    }
});

// Функция предназначена для добавления токена MCF в кошелек MetaMask пользователя по его запросу.
async function addTokenToMetamask() {
    if (!window.ethereum) {
        alert('Пожалуйста, установите MetaMask для добавления токена.');
        return;
    }

    try {
        const wasAdded = await window.ethereum.request({
            method: 'wallet_watchAsset',
            params: {
                type: 'ERC20', 
                options: {
                    address: MCF_TOKEN_ADDRESS_FOR_MM, 
                    symbol: TOKEN_SYMBOL, 
                    decimals: TOKEN_DECIMALS, 
                    image: 'https://i.ibb.co/mVJrrGwY/image-2.png'
                },
            },
        });

        if (wasAdded) {
            console.log('Токен MCF успешно добавлен в MetaMask!');
        } else {
            console.log('Пользователь отклонил добавление токена.');
        }
    } catch (error) {
        console.error("Ошибка при добавлении токена:", error);
        alert('Произошла ошибка при попытке добавить токен.');
    }
}