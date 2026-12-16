import { Directory } from '../search'
import { guides } from '../source'

export default function Home() {
  const tasks = guides.flatMap(({ url, description, product, task, keywords }) =>
    task ? [{ url, title: task, excerpt: description, product, keywords }] : [],
  )
  const sections = Map.groupBy(tasks, (task) => task.product)
  const [cloud = [], sdk = []] = sections.values()
  return (
    <Directory
      tasks={cloud
        .flatMap((task, i) => [task, ...sdk.slice(i, i + 1)])
        .concat(sdk.slice(cloud.length))}
    />
  )
}
