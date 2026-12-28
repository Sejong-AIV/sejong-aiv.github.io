{
  "title": "CARSA Unmanned Mobility",
  "competition": "Student Creative Mobility Competition (2025) · Student AI & Software Mobility Competition (2026)",
  "period": "2025.07 ~ 2026.10",
  "vehicle": "ERP42 · MORAI simulator",
  "result": "2026 finalist, AI-integrated autonomous driving division",
  "parts": [
    "Perception",
    "Localization",
    "Planning",
    "Control",
    "HW"
  ],
  "summary": "We tested parking and tunnel driving with ERP42 at K-City in Hwaseong in 2025. In 2026 we developed lane detection and obstacle avoidance in MORAI.",
  "cover": "11.webp",
  "gallery": [],
  "alt_as_caption": false,
  "featured": true,
  "order": 20,
  "activities": [
    "DQ5cUW_E91O"
  ],
  "links": [],
  "video": "run.mp4",
  "video_poster": "poster.webp",
  "youtube": ""
}
## Competition overview

The 2025 Student Creative Mobility Competition took place at K-City, the Korea Automobile Testing & Research Institute’s test facility in Hwaseong, Gyeonggi Province. In the Unmanned Mobility division, we had to drive a real vehicle through a cone course and a tunnel, find an open space and park. Other tasks included following traffic signals through an intersection, avoiding obstacles and stopping at a designated sign.

![Official poster for the 2025 Student Creative Mobility Competition](carsa-2025.jpg){width=76%}

[Korea Transportation Safety Authority · 2025 event details and poster (Korean)](https://main.kotsa.or.kr/portal/bbs/report_view.do?bbscCode=report&bbscSeqn=18719&menuCode=05010200)

The 2026 Student AI & Software Mobility Competition kept its student-built vehicle division and added an AI-integrated autonomous driving division. In the new division, teams ran their software in a virtual replica of K-City. Scoring depended on task success rates and time to finish. AIV competed in the finals of this division.

![Official poster for the 2026 Student AI & Software Mobility Competition](carsa-2026.png){width=76%}

[Ministry of Land, Infrastructure and Transport · 2026 event details and poster on page 3 (Korean)](https://eiec.kdi.re.kr/policy/materialView.do?num=288613)

## Vehicle setup

We designed a frame for the camera and LiDAR on our ERP42 and assembled it from aluminum extrusions. We calibrated the sensors so that LiDAR measurements lined up with the same objects in the camera image.

![Design for the camera and LiDAR frame](08.webp)
![Assembling the frame on ERP42](07.webp)

## Driving tests

At K-City, we tilted the camera down for a better view of traffic signals. On the cone course, we used cone colors to distinguish the two edges of the track and planned a path between them.

![Traffic light detection at an intersection](10.webp)
![Cones identified by color](02.webp)

We recreated the dimensions and angles of the parking spaces we measured on site in Gazebo. We used Hybrid A* to plan a path into an angled space and reverse out. In the tunnel, we identified drivable pavement in the front camera feed.

![Angled parking path](04.webp)
![Drivable area in the tunnel](03.webp)

![Our practice route at K-City](01.webp "Our practice route at K-City")

## Simulation

In 2026 we tested lane detection in a foggy tunnel in MORAI. We retrained our traffic light model and added footage of pedestrians in fog to our training data.

We investigated why tracking IDs changed when LiDAR split a single object into two detections. To avoid a stationary obstacle, we generated candidate paths on both sides and picked one that cleared it.

![Lane detection in fog](06.webp)
![Obstacle avoidance path](05.webp)

## At the competition

At K-City in Hwaseong in 2025, we serviced the vehicle and set up cones for night practice.

![Checking equipment on the chassis](DQ5cUW_E91O-03.webp)
![Working in the team staging area](DQ5cUW_E91O-04.webp)

![Night practice with cones](DQ5cUW_E91O-05.webp)
![ERP42 at the checkered flag](DQ5cUW_E91O-06.webp)

![Servicing the vehicle before a run](DQ5cUW_E91O-07.webp)
![Team members at our booth](DQ5cUW_E91O-08.webp)

![AIV at the 2025 Student Creative Mobility Competition](DQ5cUW_E91O-01.webp)
