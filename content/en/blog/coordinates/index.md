{
  "title": "From vehicle coordinates to map coordinates",
  "date": "2026-12-02",
  "author": "AIV Technical Blog",
  "part": "Localization",
  "summary": "Use a traffic cone to see how a point in vehicle coordinates maps to a global position.",
  "figure": "coordinates",
  "note": "This example illustrates a concept. It does not describe the implementation or performance of our competition algorithms."
}
A cone is 2 m in front of the car. Where should we plot it on the map when the car faces north? What if it faces east?

## The vehicle frame

Let x point forward and y point left. The cone is at (2, 0) in this frame. To plot it on the map, we also need the car’s position and heading.

## Rotate into the map frame, then add the car’s position

On the map, x points east and y points north. If the car is at (10, 5) facing north, a cone 2 m ahead is 2 m north of the car, at (10, 7). If the car faces east at the same location and the cone is still 2 m ahead, the cone is at (12, 5).

## Check against a driving log

Keep the cone fixed and turn the car. The cone’s coordinates in the vehicle frame will change, but its map position should stay almost constant. If the plotted point rotates with the car, check the direction of rotation and the angle units first.
