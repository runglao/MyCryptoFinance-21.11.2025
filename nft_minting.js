// Основной обработчик клика по кнопке минта NFT. 
// Выполняет проверку одобрения (Approve) и сам минт (mintByMCF).
async function handleMint(event) {
    const button = event.currentTarget;
    const priceMCF = parseInt(button.dataset.priceMcf);
    const tokenIdToMint = button.dataset.tokenId; 

    if (!signer) {
        setStatus("Пожалуйста, подключите кошелек.", true);
        await connectWallet();
        if (!signer) return;
    }

    if (!tokenIdToMint) {
        setStatus("Ошибка: Не удалось определить ID токена для минта.", true);
        return;
    }

    button.disabled = true;
    const originalText = button.textContent;
    let mintTxHash = null; 
    
    try {
        // 1. Конвертируем цену в Tiny Units
        const priceTinyUnits = ethers.BigNumber.from(priceMCF).mul(EIGHTEEN_DECIMALS); 

        // --- ШАГ 1: ПРОВЕРКА И ОДОБРЕНИЕ (APPROVE) ---
        const mcfContract = new ethers.Contract(MCF_TOKEN_ADDRESS, MCF_ABI, signer); 
        
        setStatus(`Проверка одобрения ${priceMCF} MCF для NFT #${tokenIdToMint}... (Шаг 1/2)`, false);
        const approvedAmount = await mcfContract.allowance(userAddress, NFT_CONTRACT_ADDRESS); 

        if (approvedAmount.lt(priceTinyUnits)) {
            button.textContent = "Подтвердите Одобрение MCF";
            
            // 💡 НОВОЕ: Показываем модальное окно для Approve
            showModal("Одобрение MCF...", "Подтвердите транзакцию для разрешения контракту тратить MCF. Ожидаем подтверждения...", null);
            
            const approvalTx = await mcfContract.approve(NFT_CONTRACT_ADDRESS, priceTinyUnits);
            
            // Обновляем модальное окно на ожидание подтверждения
            showModal("Ожидание подтверждения...", "Транзакция одобрения отправлена. Ожидаем 1-2 блока. Хэш: " + approvalTx.hash.substring(0, 10) + "...", approvalTx.hash);
            
            await approvalTx.wait();
            
            // После успеха: закрываем модальное окно, чтобы показать результат
            transactionModal.style.display = 'none'; 
            setStatus("Одобрение MCF успешно подтверждено. Переход к минту.", false);
        } else {
             setStatus("Одобрение MCF уже активно. Переход к минту.", false);
        }

        // --- ШАГ 2: МИНТ NFT ---
        button.textContent = `Подтвердите Минт NFT #${tokenIdToMint} (Шаг 2/2)`;
        
        // 💡 НОВОЕ: Показываем модальное окно для Mint
        showModal("Минт NFT...", "Подтвердите вторую транзакцию для минта токена.", null);
        setStatus(`Начинается минт NFT #${tokenIdToMint}. Подтвердите вторую транзакцию...`, false);
        
        const nftContract = new ethers.Contract(NFT_CONTRACT_ADDRESS, NFT_ABI, signer); 

        const mintTx = await nftContract.mintByMCF(tokenIdToMint);
        mintTxHash = mintTx.hash; 
        
        // 💡 НОВОЕ: Обновляем модальное окно на ожидание
        showModal("Ожидание подтверждения...", "Транзакция минта отправлена. Ожидаем подтверждения в сети.", mintTxHash);
        
        const receipt = await mintTx.wait();

        // 💡 НОВОЕ: Показываем финальный статус в модальном окне
        let successMessage = `🎉 Поздравляем! NFT #${tokenIdToMint} успешно заминчен за ${priceMCF} MCF!`;
        showModal("Успех!", successMessage, mintTxHash);

        setStatus(successMessage, false);
        button.textContent = "ЗАМИНЧЕНО!";
        
        // Обновляем статус всех кнопок
        await updateMintButtonStatus(); 

    } catch (error) {
        console.error("Ошибка минта:", error);
        
        let msg = "Произошла ошибка транзакции. См. консоль.";
        if (error.code === 4001) {
             msg = "Транзакция отменена пользователем. Попробуйте еще раз.";
        } else if (error.message.includes("execution reverted")) {
             msg = "Транзакция отменена контрактом. Возможно, NFT уже заминчен или не хватает средств/одобрения.";
        }
        
        // 💡 НОВОЕ: Показываем ошибку в модальном окне
        showModal("Ошибка транзакции!", msg, mintTxHash, true); 
        
        setStatus(msg, true);
        button.textContent = originalText;
    } finally {
        if (button.textContent !== "ЗАМИНЧЕНО!") {
            button.disabled = false;
        }
    }
}

// Привязывает функцию handleMint к клику на всех кнопках с классом .mint-button.
function setupNFTMintListeners() {
    const mintButtons = document.querySelectorAll('.mint-button');

    mintButtons.forEach(button => {
        
        button.addEventListener('click', handleMint); 
    });
    
}

// Проверяет, владеет ли уже подключенный пользователь NFT с указанным Edition ID.
async function checkEditionOwnership(editionId) {
    if (!nftContract) {
        
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const signer = provider.getSigner();
        nftContract = new ethers.Contract(NFT_CONTRACT_ADDRESS, NFT_ABI, signer); 
    }
    
    const isOwned = await nftContract.hasEditionMinted(userAddress, editionId);
    return isOwned;
}

// Обновляет состояние всех кнопок минта NFT, отключая те, для которых NFT уже заминчен.
async function updateMintButtonStatus() {
    
    let currentMintButtons = mintButtons;
    if (!currentMintButtons) {
        currentMintButtons = document.querySelectorAll('.mint-button');
    }
    
    // userAddress должен быть инициализирован
    if (!currentMintButtons || !userAddress || !provider) {
        // Мы используем console.warn, чтобы не пугать пользователя
        console.warn("NFT Status Check: User address or buttons not fully initialized.");
        return;
    }
    
    setStatus("Проверка уже заминченных NFT...", false);

    
    const checks = Array.from(currentMintButtons).map(async (button) => {
        
        // Мы используем tokenId как Edition ID (1-8)
        const editionId = parseInt(button.dataset.tokenId);
        const priceMCF = button.dataset.priceMcf;
        
        if (!editionId) return;

        const isOwned = await checkEditionOwnership(editionId); 
        
        if (isOwned) {
            // Логика для ЗАМИНЧЕННОЙ кнопки
            button.disabled = true;
            button.textContent = "УЖЕ ЗАМИНЧЕНО!";
            button.classList.add('minted-owned'); 
        } else {
            // Логика для ДОСТУПНОЙ кнопки
            button.disabled = false;
            button.textContent = `Минт за ${priceMCF} MCF`;
            button.classList.remove('minted-owned');
        }
    });

    await Promise.all(checks);
    
    setStatus("", false); 
}

// Инициализирует DOM-элементы модального окна транзакций и настраивает слушатели для его закрытия.
function initModalElements() {
    transactionModal = document.getElementById('transactionModal');
    const closeButton = transactionModal.querySelector('.close-button');
    const modalCloseBtn = document.getElementById('modalCloseBtn');
    
    // Закрытие по кнопке X
    closeButton.onclick = () => { transactionModal.style.display = 'none'; };
    // Закрытие по кнопке "Закрыть" внутри модального окна
    modalCloseBtn.onclick = () => { transactionModal.style.display = 'none'; };

    // Закрытие по клику вне модального окна
    window.onclick = (event) => {
        if (event.target === transactionModal) {
            transactionModal.style.display = 'none';
        }
    };
}

// Динамически отображает модальное окно, показывая статус транзакции (ожидание, успех, ошибка, ссылка на Etherscan).
function showModal(title, message, txHash = null, isError = false) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalMessage').textContent = message;
    
    const loader = transactionModal.querySelector('.loader');
    const modalCloseBtn = document.getElementById('modalCloseBtn');
    const modalTxLink = document.getElementById('modalTxLink');
    
    // Скрываем/показываем спиннер
    loader.style.display = (title.includes("Ожидание") || title.includes("в процессе")) ? 'block' : 'none';
    
    // Скрываем/показываем кнопку закрытия
    modalCloseBtn.style.display = isError || !loader.style.display ? 'block' : 'none';
    
    // Обновляем ссылку на транзакцию
    if (txHash) {
        // Замените YOUR_EXPLORER_URL на реальный URL вашего блокчейн-эксплорера
        modalTxLink.href = `https://sepolia.etherscan.io/tx/${txHash}`;
        modalTxLink.textContent = 'Посмотреть транзакцию';
        modalTxLink.style.display = 'block';
    } else {
        modalTxLink.style.display = 'none';
    }
    
    transactionModal.style.display = 'block';
}