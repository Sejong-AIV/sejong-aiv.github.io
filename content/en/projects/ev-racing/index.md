{
  "title": "1/2-Scale Autonomous Racing",
  "competition": "International University Students EV Autonomous Driving Competition · Advanced Autonomous Robot Race",
  "period": "2025.02 ~ 2026.05",
  "vehicle": "ERP42 Racing",
  "result": "Jeju, 1/2 scale: 2025 winner · 2026 Encouragement Award",
  "parts": [
    "Perception",
    "Localization",
    "Planning",
    "Control",
    "HW"
  ],
  "summary": "We raced ERP42 Racing at Chungbuk National University and on Jeju Island. In Jeju’s 1/2-scale division, we won in 2025 and earned an Encouragement Award in 2026.",
  "cover": "cover.webp",
  "gallery": [],
  "alt_as_caption": false,
  "featured": true,
  "order": 10,
  "activities": [
    "DLRyO6ozTDB",
    "DQrHg4gEydV",
    "DXvoxP-E8nM",
    "DaHR-gOE8sR"
  ],
  "links": [
    {
      "title": "Sejong University’s AIV wins the International University Students EV Autonomous Driving Competition",
      "source": "Sejong University Newsroom · July 24, 2025",
      "url": "https://pr.sejong.ac.kr/news/today/press-release.do?articleNo=853507&mode=view"
    },
    {
      "title": "Sejong’s AIV takes first place in the International University Students EV Autonomous Driving Competition",
      "source": "Herald Business · July 23, 2025",
      "url": "https://www.heraldk.com/article/2025072322010990824"
    },
    {
      "title": "Sejong’s AIV stands out at an international autonomous driving competition",
      "source": "University Journal · April 13, 2026",
      "url": "https://dhnews.co.kr/news/view/1065576321303961"
    },
    {
      "title": "300 autonomous driving students compete at Jeju Shinhwa World",
      "source": "ETNews · April 6, 2026",
      "url": "https://www.etnews.com/20260406000045"
    }
  ],
  "video": "",
  "video_poster": "",
  "youtube": ""
}
## Competition overview

In the 1/2-scale division of the International University Students EV Autonomous Driving Competition, electric race cars compete for position on the same track. Each car has to follow its route, pass other cars, avoid obstacles and brake when a collision is likely.

We entered Round 1 of the Autonomous Robot Race at Chungbuk National University for the first time in 2025, finishing 6th in the final. We went on to win the 1/2-scale division of the 4th International University Students EV Autonomous Driving Competition at Jeju Shinhwa World.

![Race cars sharing the track at Jeju Shinhwa World in 2025](DQrHg4gEydV-05.webp)

[Sejong University Newsroom · Our 2025 Jeju win and overtaking strategy in 1/2 scale (Korean)](https://pr.sejong.ac.kr/news/today/press-release.do?articleNo=853507&mode=view)

At the 5th competition at Jeju Shinhwa World in 2026, we entered all three divisions: 1/2, 1/5 and 1/10 scale. We received an Encouragement Award in 1/2 scale. We also raced in Round 2 of the Autonomous Robot Race at Chungbuk National University’s Ochang campus.

![Official poster for the 5th International University Students EV Autonomous Driving Competition, 2026](ev-2026.png){width=76%}

[International e-Mobility Expo · 5th competition announcement and poster (Korean)](https://ievexpo.org/notice/28) · [Jeju Shinhwa World venue and course details (Korean)](https://ievexpo.org/notice/31)

## Vehicle setup

We fitted equipment mounts to ERP42 Racing, the designated race vehicle, and connected the onboard computer over a serial link. We entered the car’s specifications into the controller and checked that commands and vehicle status data passed correctly in both directions.

![Checking equipment before practice at Chungbuk National University](05.webp)

On the roof of our campus parking garage, we measured vehicle heading with different GPS board combinations and settings. In simulation, we used an extended Kalman filter to estimate position and velocity.

## Driving tests

We varied the path and controller settings on our campus field and the Chungbuk track. We identified corners where the car strayed from its planned path and compared the actual trajectory with changes in speed.

![Path around the track](08.webp)
![Trajectory and speed during qualifying at Chungbuk](06.webp "Trajectory and speed during qualifying at Chungbuk")

In Jeju, we predicted the other car’s path to decide when to pass. The following year, we modeled both lanes and the merge on the Jeju track to simulate LiDAR readings with two cars driving together.

![Merge on the Jeju track](01.webp)
![Two-car simulation](04.webp)

We set up boxes and cones to check whether LiDAR could keep tracking the same object. We planned routes around obstacles, measured stopping distance on the car and investigated cases where automatic emergency braking did not work as expected.

![Obstacle avoidance path](03.webp)
![Vehicle positions tracked with LiDAR](02.webp "Vehicle positions tracked with LiDAR")

## 2025 race photos

![Cars lined up at the Chungbuk track](DLRyO6ozTDB-02.webp)
![A section of the Chungbuk course](DLRyO6ozTDB-07.webp)

![ERP42 Racing during night practice](DLRyO6ozTDB-06.webp)
![Race car chassis and wheels](DLRyO6ozTDB-09.webp)

![AIV and car 00 at our first robot race](DLRyO6ozTDB-01.webp)

![Checking sensors at the Jeju competition](DQrHg4gEydV-04.webp)
![Our pit area at Jeju Shinhwa World](DQrHg4gEydV-06.webp)

![AIV, winners of the 1/2-scale division at the 4th International University Students EV Autonomous Driving Competition](DQrHg4gEydV-01.webp)

## 2026 race photos

![Checking the car in Jeju](DXvoxP-E8nM-05.webp)
![Preparing the chassis for a run](DXvoxP-E8nM-06.webp)

![Working at the trackside booth](DXvoxP-E8nM-08.webp)
![Nighttime vehicle checks](DXvoxP-E8nM-11.webp)

![AIV members competing in all three divisions in Jeju](DXvoxP-E8nM-01.webp)

![Car 00 at Chungbuk](DaHR-gOE8sR-02.webp)
![Team members checking equipment in front of the car](DaHR-gOE8sR-09.webp)

![Checking a laptop during night testing](DaHR-gOE8sR-05.webp)
![Preparing for a night run at Chungbuk](DaHR-gOE8sR-06.webp)

![Round 2 at Chungbuk National University’s Ochang campus](DaHR-gOE8sR-01.webp)
