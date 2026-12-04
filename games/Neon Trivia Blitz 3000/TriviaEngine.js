import { CONFIG } from './config.js';

// Offline question bank (used when the Open Trivia DB is rate-limited or unreachable): [categoryId, question, correct, [wrong x3]]
const FALLBACK_BANK = [
    [17,"What gas do plants absorb?","Carbon Dioxide",["Oxygen","Nitrogen","Helium"]],
    [17,"Human body temperature is?","36-37°C",["20°C","45°C","30°C"]],
    [17,"The Earth is shaped like?","Oblate sphere",["Flat","Perfect sphere","Cube"]],
    [17,"Atomic number represents?","Protons",["Neutrons","Electrons","Mass"]],
    [17,"Which planet has rings?","Saturn",["Mars","Earth","Mercury"]],
    [23,"Who discovered America?","Columbus",["Napoleon","Einstein","Tesla"]],
    [23,"Roman Empire fell in?","476 AD",["100 AD","1500 AD","900 AD"]],
    [23,"First president of USA?","Washington",["Lincoln","Jefferson","Adams"]],
    [23,"Pyramids belong to?","Egypt",["Greece","China","Rome"]],
    [23,"World War II ended?","1945",["1940","1947","1955"]],
    [22,"Largest continent?","Asia",["Europe","Africa","America"]],
    [22,"Longest river?","Amazon",["Nile","Yangtze","Danube"]],
    [22,"Capital of Japan?","Tokyo",["Osaka","Kyoto","Nagoya"]],
    [22,"Mount Everest is in?","Nepal",["China","India","Bhutan"]],
    [22,"Smallest country?","Vatican",["Malta","Monaco","Andorra"]],
    [18,"CPU stands for?","Central Processing Unit",["Computer Power Unit","Central Program Utility","Control Unit"]],
    [18,"HTTPS means?","Secure HTTP",["Unsafe","Server Mode","Encryption"]],
    [18,"GPU used for?","Graphics",["Audio","Networking","Storage"]],
    [18,"RAM means?","Random Access Memory",["Read All Memory","Rapid Access Mode","Real Allocation Memory"]],
    [18,"JavaScript runs where?","Browser",["Only server","Database","OS"]],
    [15,"Creator of Mario?","Nintendo",["Sony","Naughty Dog","Ubisoft"]],
    [15,"Minecraft is written in?","Java",["C++","Python","Lua"]],
    [15,"Fortnite genre?","Battle Royale",["RPG","Puzzle","Racing"]],
    [15,"League of Legends developer?","Riot Games",["EA","Valve","Ubisoft"]],
    [15,"First PlayStation release year?","1994",["1990","1999","2001"]],
    [15,"What year was the first Xbox released?","2001",["1998","2005","2007"]],
    [15,"Which company created the Sonic franchise?","SEGA",["Nintendo","Capcom","Konami"]],
    [15,"In which game do you fight the Ender Dragon?","Minecraft",["Terraria","Roblox","Fortnite"]],
    [15,"Which game features the character Solid Snake?","Metal Gear",["Halo","Gears of War","Mass Effect"]],
    [15,"Who is the main protagonist of The Witcher series?","Geralt of Rivia",["Ezio","Gordon Freeman","Marcus Fenix"]],
    [15,"Which studio created GTA V?","Rockstar North",["Ubisoft","EA","Valve"]],
    [15,"Which game is known for the phrase “Finish Him!”?","Mortal Kombat",["Tekken","Street Fighter","Injustice"]],
    [15,"What is the best-selling console of all time?","PS2",["PS4","Switch","Xbox 360"]],
    [15,"What genre is Starcraft?","RTS",["RPG","MOBA","FPS"]],
    [15,"Which company owns Blizzard?","Microsoft",["Sony","Tencent","Embracer"]],
    [15,"The Master Chief belongs to which franchise?","Halo",["Destiny","Mass Effect","Gears of War"]],
    [15,"Which game introduced the Creeper enemy?","Minecraft",["Terraria","Roblox","Fortnite"]],
    [15,"Who created the Dark Souls series?","FromSoftware",["Capcom","Square Enix","Sega"]],
    [15,"Mario’s brother is named?","Luigi",["Wario","Toad","Bowser"]],
    [15,"First Pokémon games released?","Red & Green",["Ruby & Sapphire","Blue & Yellow","Gold & Silver"]],
    [15,"In which game do you build vaults?","Fallout",["Doom","Skyrim","Far Cry"]],
    [15,"PUBG is short for?","PlayerUnknown’s Battlegrounds",["Public Gaming","Players Underground","Pro Ultimate Battle Game"]],
    [15,"Which game features Ryu and Ken?","Street Fighter",["Tekken","Mortal Kombat","Dead or Alive"]],
    [15,"Which franchise features Triforce?","Zelda",["Mario","Metroid","Kirby"]],
    [15,"Kratos is from which series?","God of War",["Devil May Cry","Dark Souls","Doom"]],
    [15,"Which game popularized the term “Battle Royale”?","PUBG",["Fortnite","Apex Legends","Warzone"]],
    [15,"Which company made the Switch console?","Nintendo",["Sony","Microsoft","Sega"]],
    [15,"What is the currency in Fortnite?","V-Bucks",["Robux","Coins","Credits"]],
    [15,"Which game introduced the creeper-like Stalker enemy?","Dead Space",["Halo","Metro","Doom"]],
    [15,"Which genre is Diablo?","Action RPG",["FPS","Puzzle","Sports"]],
    [15,"Which studio created Cyberpunk 2077?","CD Projekt Red",["BioWare","Rockstar","Bethesda"]],
    [15,"Which game features Lara Croft?","Tomb Raider",["Uncharted","Hitman","Just Cause"]],
    [15,"Which game includes the map “Dust II”?","CS:GO",["Valorant","Overwatch","Call of Duty"]],
    [15,"Yoshi belongs to which franchise?","Mario",["Zelda","Kirby","Metroid"]],
    [15,"Which game features Gerudo Valley music?","Zelda: Ocarina of Time",["Mario 64","FF7","Metroid Prime"]],
    [15,"First Call of Duty was released in?","2003",["1998","2000","2006"]],
    [15,"Which game features Vault-Tec?","Fallout",["Doom","Half-Life","Borderlands"]],
    [15,"The Overwatch character Tracer’s power is?","Blink/Recall",["Teleport","Stealth","Shield"]],
    [15,"Which game engine powers Fortnite?","Unreal",["Unity","Godot","CryEngine"]],
    [15,"Which game introduced the character Aloy?","Horizon Zero Dawn",["Witcher","Skyrim","Mass Effect"]],
    [15,"Which platformer features rings as collectibles?","Sonic",["Mario","Rayman","Crash"]],
    [15,"What is Link’s main weapon?","Sword",["Spear","Magic Staff","Bow"]],
    [15,"Which game has “Nuke Town”?","Call of Duty",["Battlefield","Halo","Apex Legends"]],
    [15,"Pac-Man ghosts have how many colors?","4",["2","3","5"]],
    [15,"DOOM (1993) was created by?","id Software",["Valve","Epic","Bethesda"]],
    [15,"Which game is known for “You Died” screen?","Dark Souls",["Bloodborne","Dead Cells","Sekiro"]],
    [15,"Witcher games are based on?","Books",["Movies","Comics","Manga"]],
    [15,"What is the name of Mario’s dinosaur friend?","Yoshi",["Birdo","Bowser Jr","Toad"]],
    [15,"Which series features the Umbrella Corporation?","Resident Evil",["Silent Hill","Dead Space","Dying Light"]],
    [15,"Which game introduced Redstone mechanics?","Minecraft",["Terraria","Roblox","Factorio"]],
    [15,"Agent 47 is from which franchise?","Hitman",["Splinter Cell","Watch Dogs","Dishonored"]],
    [15,"Which game features Master Sword?","Zelda",["Final Fantasy","Elden Ring","Monster Hunter"]],
    [15,"What genre is Counter-Strike?","FPS",["TPS","MOBA","RTS"]],
    [15,"The company behind Assassin’s Creed is?","Ubisoft",["EA","Rockstar","Square Enix"]],
    [15,"Which game popularized loot boxes?","Overwatch",["Fortnite","Halo 3","Apex"]],
    [17,"What is the chemical symbol for gold?","Au",["Ag","Gd","Go"]],
    [17,"What organ pumps blood through the body?","Heart",["Liver","Lungs","Kidneys"]],
    [17,"What is the speed of sound?","343 m/s",["100 m/s","600 m/s","1200 m/s"]],
    [17,"Which gas makes up most of the Earth’s atmosphere?","Nitrogen",["Oxygen","Carbon Dioxide","Hydrogen"]],
    [17,"What type of energy does the sun provide?","Solar",["Nuclear","Chemical","Kinetic"]],
    [17,"Which vitamin do we get from sunlight?","D",["A","C","K"]],
    [17,"What is the hardest natural substance?","Diamond",["Steel","Quartz","Platinum"]],
    [17,"A scientist who studies rocks is called?","Geologist",["Biologist","Chemist","Botanist"]],
    [17,"What is the boiling point of water?","100°C",["50°C","150°C","200°C"]],
    [17,"The human skeleton has approximately how many bones?","206",["106","306","406"]],
    [23,"Who was the first man on the Moon?","Armstrong",["Aldrin","Gagarin","Collins"]],
    [23,"The Roman Empire existed for how long?","1000 years",["100 years","500 years","1500 years"]],
    [23,"Who was the first Emperor of China?","Qin Shi Huang",["Kublai Khan","Sun Tzu","Liu Bang"]],
    [23,"What ship famously sank in 1912?","Titanic",["Bismarck","Olympic","Endeavour"]],
    [23,"The Cold War was mainly between?","US & USSR",["US & Germany","China & India","France & UK"]],
    [23,"Which civilization built Machu Picchu?","Inca",["Maya","Aztec","Olmec"]],
    [23,"Who painted the Mona Lisa?","Da Vinci",["Van Gogh","Picasso","Michelangelo"]],
    [23,"World War I started in?","1914",["1920","1939","1945"]],
    [23,"Who discovered penicillin?","Fleming",["Newton","Darwin","Tesla"]],
    [23,"The Great Wall of China was built for what purpose?","Defense",["Tourism","Transport","Religion"]],
    [22,"What is the largest desert?","Sahara",["Gobi","Kalahari","Arctic"]],
    [22,"What country has the most islands?","Sweden",["Japan","Indonesia","Greece"]],
    [22,"Which is the largest ocean?","Pacific",["Atlantic","Indian","Arctic"]],
    [22,"Which country is known as “The Land of Fire and Ice”?","Iceland",["New Zealand","Finland","Norway"]],
    [22,"Which river runs through Egypt?","Nile",["Amazon","Euphrates","Danube"]],
    [22,"Mount Kilimanjaro is in which continent?","Africa",["Asia","Europe","South America"]],
    [22,"Which city is known as The Big Apple?","New York",["London","Paris","Tokyo"]],
    [22,"What continent is Australia?","Continent",["Country","Island","Region"]],
    [22,"The capital of Canada is?","Ottawa",["Toronto","Vancouver","Montreal"]],
    [22,"Which country has the longest coastline?","Canada",["USA","Russia","Australia"]],
    [18,"What does “AI” stand for?","Artificial Intelligence",["Automatic Input","Advanced Interface","Analog Integration"]],
    [18,"Who founded Microsoft?","Gates",["Jobs","Musk","Page"]],
    [18,"HTML is used for?","Webpages",["Databases","Images","Games"]],
    [18,"SSD stands for?","Solid State Drive",["Secure System Data","Software Storage Device","Speed Storage Disk"]],
    [18,"What is Bitcoin?","Cryptocurrency",["Stock","Bank","Software"]],
    [18,"What does “URL” mean?","Uniform Resource Locator",["User Random Link","Universal Redirect Line","Unified Routing Logic"]],
    [18,"Android OS is owned by?","Google",["Apple","Samsung","Nokia"]],
    [18,"Which company created the iPhone?","Apple",["Google","Samsung","Huawei"]],
    [18,"What is the main language used for Android apps?","Java",["C#","Swift","Rust"]],
    [18,"USB stands for?","Universal Serial Bus",["Union Serial Bus","Universal System Bridge","Unit Signal Board"]],
    [11,"Who directed Titanic?","Cameron",["Nolan","Spielberg","Fincher"]],
    [11,"“I’ll be back” is from which movie?","Terminator",["Rambo","Rocky","Predator"]],
    [11,"Harry Potter’s pet owl is named?","Hedwig",["Errol","Crookshanks","Dolores"]],
    [11,"The Joker belongs to which universe?","DC",["Marvel","Image","Dark Horse"]],
    [11,"Which movie features the Infinity Gauntlet?","Endgame",["Avatar","Joker","Matrix"]],
    [21,"In football, how many players per team?","11",["9","10","12"]],
    [21,"The Olympics are held every?","4 years",["2 years","3 years","5 years"]],
    [21,"What sport uses a shuttlecock?","Badminton",["Tennis","Squash","Cricket"]],
    [21,"Who is “The King of Football”?","Pele",["Ronaldo","Messi","Maradona"]],
    [21,"NBA stands for?","National Basketball Association",["National Baseball Association","Northern Boxing Association","New Ball Association"]],
    [9,"How many days are in a leap year?","366",["364","365","367"]],
    [9,"What is the capital of France?","Paris",["Madrid","Berlin","Rome"]],
    [9,"How many continents are on Earth?","7",["5","6","8"]],
    [9,"Which animal is known as King of the Jungle?","Lion",["Tiger","Leopard","Panther"]],
    [9,"What is the largest mammal?","Blue Whale",["Elephant","Hippo","Rhino"]],
    [11,"Which film series is famous for the line \"May the Force be with you\"?","Star Wars",["Star Trek","Avatar","Dune"]],
    [11,"Who directed \"Jurassic Park\" (1993)?","Steven Spielberg",["James Cameron","George Lucas","Ridley Scott"]],
    [11,"In \"The Lion King\", what is the name of Simba's father?","Mufasa",["Scar","Rafiki","Zazu"]],
    [11,"Which film won the first Oscar for Best Animated Feature?","Shrek",["Toy Story","Finding Nemo","Spirited Away"]],
    [11,"Which hobbit carries the One Ring to Mount Doom?","Frodo",["Bilbo","Merry","Pippin"]],
    [11,"Who played Jack in \"Titanic\" (1997)?","Leonardo DiCaprio",["Brad Pitt","Tom Cruise","Matt Damon"]],
    [11,"In \"The Matrix\", which pill does Neo take?","Red",["Blue","Green","Yellow"]],
    [11,"Which animated film features the song \"Let It Go\"?","Frozen",["Moana","Tangled","Encanto"]],
    [11,"What is the name of the cowboy toy in \"Toy Story\"?","Woody",["Buzz","Rex","Hamm"]],
    [11,"Which film series follows the spy Ethan Hunt?","Mission: Impossible",["James Bond","Jason Bourne","John Wick"]],
    [21,"How many players does a soccer team have on the field?","11",["10","9","12"]],
    [21,"In which sport do you score a \"touchdown\"?","American football",["Baseball","Cricket","Ice hockey"]],
    [21,"How many rings are on the Olympic flag?","5",["4","6","7"]],
    [21,"Which city hosted the 2016 Summer Olympics?","Rio de Janeiro",["Tokyo","London","Beijing"]],
    [21,"In tennis, what is a score of zero called?","Love",["Nil","Duck","Blank"]],
    [21,"How long is a marathon?","42.195 km",["26.2 km","50 km","21.1 km"]],
    [21,"In basketball, how many points is a shot from behind the arc worth?","3",["2","4","1"]],
    [21,"In which sport is a score of one under par called a \"birdie\"?","Golf",["Tennis","Bowling","Boxing"]],
    [21,"How many players does a volleyball team have on court?","6",["5","7","9"]],
    [21,"What colour jersey does the leader of the Tour de France wear?","Yellow",["Green","Red","Blue"]],
    [9,"How many sides does a hexagon have?","6",["5","7","8"]],
    [9,"How many legs does a spider have?","8",["6","10","12"]],
    [9,"Which colour do you get by mixing blue and yellow?","Green",["Purple","Orange","Brown"]],
    [9,"What is the smallest prime number?","2",["1","3","0"]],
    [9,"How many strings does a standard guitar have?","6",["4","5","7"]],
    [9,"Which month has the fewest days?","February",["April","June","November"]],
    [9,"How many colours are traditionally named in a rainbow?","7",["5","6","8"]],
    [9,"How many zeros are in one million?","6",["5","7","9"]],
    [9,"What shape is a standard stop sign?","Octagon",["Hexagon","Circle","Triangle"]],
    [17,"How many bones are in the adult human body?","206",["186","226","306"]],
    [17,"Roughly how fast does light travel in a vacuum?","300,000 km/s",["30,000 km/s","3,000 km/s","3,000,000 km/s"]],
    [17,"Which part of a cell holds most of its DNA?","Nucleus",["Ribosome","Cell membrane","Cytoplasm"]],
    [17,"Which force keeps the planets in orbit around the Sun?","Gravity",["Magnetism","Friction","Static electricity"]],
    [17,"What is the hardest natural material?","Diamond",["Gold","Iron","Quartz"]],
    [17,"At sea level, water boils at which temperature?","100°C",["90°C","120°C","80°C"]],
    [17,"Which organ pumps blood around the body?","Heart",["Liver","Lungs","Kidneys"]],
    [17,"What is the closest star to Earth?","The Sun",["Proxima Centauri","Sirius","Polaris"]],
    [17,"Which planet is the largest in our solar system?","Jupiter",["Saturn","Neptune","Earth"]],
    [23,"In which year did World War II end?","1945",["1939","1918","1950"]],
    [23,"Who was the first person to walk on the Moon?","Neil Armstrong",["Buzz Aldrin","Yuri Gagarin","John Glenn"]],
    [23,"Which civilisation built the pyramids of Giza?","Ancient Egyptians",["Romans","Greeks","Maya"]],
    [23,"In which year did the Berlin Wall fall?","1989",["1991","1961","1975"]],
    [23,"Who was the first President of the United States?","George Washington",["Abraham Lincoln","Thomas Jefferson","John Adams"]],
    [23,"Which ship sank on its maiden voyage in 1912?","Titanic",["Lusitania","Bismarck","Mayflower"]],
    [23,"Julius Caesar was a leader of which ancient state?","Rome",["Athens","Egypt","Persia"]],
    [23,"In which country did the Renaissance begin?","Italy",["France","England","Spain"]],
    [23,"Who was the first human to travel into space?","Yuri Gagarin",["Neil Armstrong","Alan Shepard","John Glenn"]],
    [23,"Which explorer reached the Americas in 1492?","Christopher Columbus",["Vasco da Gama","Ferdinand Magellan","James Cook"]],
    [22,"What is the capital of Australia?","Canberra",["Sydney","Melbourne","Perth"]],
    [22,"Mount Everest is part of which mountain range?","Himalayas",["Andes","Alps","Rockies"]],
    [22,"What is the largest country by area?","Russia",["Canada","China","United States"]],
    [22,"What is the capital of Canada?","Ottawa",["Toronto","Vancouver","Montreal"]],
    [22,"What is the largest hot desert in the world?","Sahara",["Gobi","Kalahari","Atacama"]],
    [22,"Which country is shaped like a boot?","Italy",["Greece","Spain","Portugal"]],
    [22,"What is the smallest country in the world?","Vatican City",["Monaco","San Marino","Malta"]],
    [22,"On which continent is Egypt?","Africa",["Asia","Europe","Oceania"]],
    [22,"What is the capital of Brazil?","Brasília",["Rio de Janeiro","São Paulo","Salvador"]],
    [22,"Which ocean lies between Africa and Australia?","Indian Ocean",["Atlantic Ocean","Pacific Ocean","Arctic Ocean"]],
    [18,"How many bits are in a byte?","8",["4","16","10"]],
    [18,"Which programming language runs natively in every web browser?","JavaScript",["Python","C++","Java"]],
    [18,"Which company makes the iPhone?","Apple",["Samsung","Google","Nokia"]],
    [18,"What does \"URL\" stand for?","Uniform Resource Locator",["Universal Routing Link","User Resource Line","Unified Remote Locator"]],
    [18,"Which number system uses only 0 and 1?","Binary",["Decimal","Hexadecimal","Octal"]],
    [12,"How many keys does a standard piano have?","88",["76","61","100"]],
    [12,"Which band recorded \"Hey Jude\"?","The Beatles",["The Rolling Stones","Queen","ABBA"]],
    [12,"Which singer is known as the \"King of Pop\"?","Michael Jackson",["Elvis Presley","Prince","Freddie Mercury"]],
    [12,"Which country does the band ABBA come from?","Sweden",["Norway","Denmark","Finland"]],
    [12,"How many lines does a musical staff have?","5",["4","6","7"]],
    [12,"Which instrument is Jimi Hendrix famous for?","Electric guitar",["Drums","Piano","Saxophone"]],
    [12,"Who composed the \"Moonlight Sonata\"?","Beethoven",["Mozart","Bach","Chopin"]],
    [12,"Freddie Mercury was the lead singer of which band?","Queen",["The Beatles","Led Zeppelin","U2"]],
    [12,"In music, what does \"forte\" mean?","Loud",["Soft","Fast","Slow"]],
    [12,"How many musicians play in a quartet?","4",["3","5","8"]]
];
const FALLBACK_CATS = {"9":["General Knowledge","🧠"],"11":["Movies","🎬"],"12":["Music","🎵"],"15":["Video Games","🎮"],"17":["Science & Nature","🧬"],"18":["Technology","💻"],"21":["Sports","⚽"],"22":["Geography","🌍"],"23":["History","📜"]};

const tl = (k, fb) => { const v = window.GI18N ? window.GI18N.t(k) : ''; return (!v || v === k) ? fb : v; };
export const catName = (n) => tl('tb_catn_' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), n);

export class TriviaEngine {
    constructor() {
        this.questions = [];
        this.currentQuestionIndex = -1;
        this.score = 0;
        this.streak = 0;
        this.isGameOver = false;
        this.timer = 0;
        this.timerInterval = null;
        this.lifelines = {
            '5050': true,
            'skip': true
        };
    }

    resetGame() {
        this.score = 0;
        this.streak = 0;
        this.currentQuestionIndex = -1;
        this.isGameOver = false;
        this.lifelines = {
            '5050': true,
            'skip': true
        };
    }

    useLifeline(type) {
        if (this.lifelines[type]) {
            this.lifelines[type] = false;
            return true;
        }
        return false;
    }

    async fetchQuestions(categoryId = null, amount = 10) {
        // The online API is English-only: other languages play the translated offline bank.
        if (window.GI18N && window.GI18N.lang && window.GI18N.lang !== 'en') {
            this.questions = this.getFallbackQuestions(categoryId, amount);
            this.currentQuestionIndex = 0;
            return true;
        }
        try {
            // amount can be passed as 1 for QOTD
            let url = `${CONFIG.TRIVIA_API}?amount=${amount}&type=multiple`;
            if (categoryId) {
                url += `&category=${categoryId}`;
            }
            
            const response = await fetch(url);
            
            if (response.status === 429) {
                console.warn('Rate limit hit (429), using fallback questions');
                this.questions = this.getFallbackQuestions(categoryId, amount);
                this.currentQuestionIndex = 0;
                return true;
            }

            const data = await response.json();

            if (data.response_code === 0) {
                const fetched = data.results.map(q => ({
                    question: this.decodeHtml(q.question),
                    correctAnswer: this.decodeHtml(q.correct_answer),
                    incorrectAnswers: q.incorrect_answers.map(a => this.decodeHtml(a)),
                    category: q.category,
                    difficulty: q.difficulty,
                    icon: this.getCategoryIcon(q.category),
                    allAnswers: this.shuffleArray([
                        this.decodeHtml(q.correct_answer),
                        ...q.incorrect_answers.map(a => this.decodeHtml(a))
                    ])
                }));

                // If fetching a batch, sort by difficulty
                if (amount > 1) {
                    const difficultyMap = { 'easy': 0, 'medium': 1, 'hard': 2 };
                    fetched.sort((a, b) => difficultyMap[a.difficulty] - difficultyMap[b.difficulty]);
                }

                this.questions = fetched.slice(0, amount);
                this.currentQuestionIndex = 0;
                return true;
            } else {
                this.questions = this.getFallbackQuestions(categoryId, amount);
                this.currentQuestionIndex = 0;
                return true;
            }
        } catch (error) {
            console.error('Error fetching questions:', error);
            this.questions = this.getFallbackQuestions(categoryId, amount);
            this.currentQuestionIndex = 0;
            return true;
        }
    }

    getCategoryIcon(categoryName) {
        const match = CONFIG.CATEGORIES.find(c => 
            categoryName.toLowerCase().includes(c.name.toLowerCase())
        );
        return match ? match.icon : '🧠';
    }

    getNextQuestion() {
        if (this.currentQuestionIndex < this.questions.length - 1) {
            this.currentQuestionIndex++;
            this.startTimer();
            return this.questions[this.currentQuestionIndex];
        }
        this.isGameOver = true;
        return null;
    }

    getCurrentQuestion() {
        return this.questions[this.currentQuestionIndex];
    }

    submitAnswer(answer) {
        const current = this.getCurrentQuestion();
        const isCorrect = answer === current.correctAnswer;
        
        let points = 0;
        if (isCorrect) {
            const diffMultiplier = current.difficulty === 'hard' ? 1.5 : (current.difficulty === 'medium' ? 1.2 : 1);
            const timeBonus = Math.floor((this.timer / CONFIG.TIMER_DURATION) * CONFIG.SPEED_BONUS_MAX);
            points = Math.floor((CONFIG.POINTS_PER_QUESTION + timeBonus) * diffMultiplier);
            this.score += points;
            this.streak++;
        } else {
            this.streak = 0;
        }

        this.stopTimer();
        return { isCorrect, points, correctAnswer: current.correctAnswer };
    }

    startTimer() {
        this.stopTimer();
        this.timer = CONFIG.TIMER_DURATION;
        this.timerInterval = setInterval(() => {
            this.timer -= 0.1;
            if (this.timer <= 0) {
                this.timer = 0;
                this.stopTimer();
            }
        }, 100);
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    decodeHtml(html) {
        const txt = document.createElement("textarea");
        txt.innerHTML = html;
        return txt.value;
    }

    shuffleArray(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    }

    // Picks `amount` random questions from the offline bank, preferring the requested category.
    // Bank text is translated through tbq_<bank index>_<q|a|w0..w2>; missing keys keep the English text.
    getFallbackQuestions(categoryId = null, amount = 10) {
        const pool = this.shuffleArray(FALLBACK_BANK.map((r, i) => [...r, i]));
        const inCat = categoryId ? pool.filter(r => r[0] == categoryId) : pool;
        const picked = inCat.slice(0, amount);
        for (const r of pool) { if (picked.length >= amount) break; if (!picked.includes(r)) picked.push(r); }
        return picked.map(([cat, q, c, w, i]) => {
            const meta = FALLBACK_CATS[cat] || ['General Knowledge', '🧠'];
            const question = tl('tbq_' + i + '_q', q), correct = tl('tbq_' + i + '_a', c);
            const wrong = w.map((x, j) => tl('tbq_' + i + '_w' + j, x));
            return {
                question,
                correctAnswer: correct,
                incorrectAnswers: wrong,
                allAnswers: this.shuffleArray([correct, ...wrong]),
                category: catName(meta[0]),
                icon: meta[1],
                difficulty: 'medium'
            };
        });
    }
}
