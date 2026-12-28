export default function AdminRepositoryFilters({value,onChange}){
 return <div className="filter-row">
  <input aria-label="Search repositories" placeholder="Search repositories" value={value.search} onChange={e=>onChange({search:e.target.value})}/>
  <input aria-label="Minimum score" type="number" min="0" max="100" placeholder="Min score" value={value.min} onChange={e=>onChange({min:e.target.value})}/>
  <input aria-label="Maximum score" type="number" min="0" max="100" placeholder="Max score" value={value.max} onChange={e=>onChange({max:e.target.value})}/>
  <input aria-label="Primary language" placeholder="Primary language" value={value.language} onChange={e=>onChange({language:e.target.value})}/>
  <select aria-label="Sort repositories" value={value.sort} onChange={e=>onChange({sort:e.target.value})}><option value="createdAt">Date imported</option><option value="name">Name</option><option value="language">Language</option></select>
  <select aria-label="Repository sort direction" value={value.direction} onChange={e=>onChange({direction:e.target.value})}><option value="desc">Descending</option><option value="asc">Ascending</option></select>
  <button className="secondary-button" onClick={()=>onChange({search:'',min:'',max:'',language:'',sort:'createdAt',direction:'desc'})}>Clear</button>
 </div>;
}
